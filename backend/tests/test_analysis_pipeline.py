"""End-to-end integration tests for Scan-to-Database analysis pipeline (ML-030 to ML-033)."""

import io
import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw
from sqlalchemy.ext.asyncio import AsyncSession

from app.schemas.analysis import AnalysisResponse
from app.services.analysis_service import AnalysisPipelineService
from app.repositories.analysis_repository import AnalysisRepository


def create_mock_medicine_image_bytes() -> bytes:
    """Creates a high-contrast mock medicine strip image in memory."""
    img = Image.new("RGB", (600, 300), color=(250, 250, 250))
    draw = ImageDraw.Draw(img)

    # Draw simulated packaging typography
    draw.text((20, 30), "DOLO-650 TABLETS", fill=(0, 0, 120))
    draw.text((20, 80), "Each uncoated tablet contains:", fill=(20, 20, 20))
    draw.text((20, 120), "Paracetamol IP 650 mg", fill=(20, 20, 20))
    draw.text((20, 160), "Excipients q.s.", fill=(80, 80, 80))
    draw.text((20, 210), "Mfg. Lic. No.: M/742/2016", fill=(100, 100, 100))

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


@pytest.mark.asyncio
async def test_pipeline_service_full_execution(db_session: AsyncSession):
    """Verifies image ingestion, OCR, extraction, INN normalization, and database persistence."""
    image_bytes = create_mock_medicine_image_bytes()
    service = AnalysisPipelineService(db_session=db_session)

    report = await service.process_image(raw_bytes=image_bytes, requested_ocr_engine="mock")

    assert isinstance(report, AnalysisResponse)
    assert report.analysis_id is not None
    assert len(report.analysis_id) > 10
    assert report.confidence.ocr_quality > 0.0
    assert report.confidence.identity_confidence > 0.0
    assert report.ocr_metadata is not None
    assert report.ocr_metadata.engine_name == "mock"
    assert report.ocr_metadata.is_mock is True

    # Verify active ingredients detected
    assert len(report.active_ingredients) > 0
    first_ing = report.active_ingredients[0]
    assert "Paracetamol" in first_ing.canonical_name

    # Verify database persistence (ML-030, ML-032)
    repo = AnalysisRepository(db_session)
    saved = await repo.get_by_id(report.analysis_id)
    assert saved is not None
    assert saved.id == report.analysis_id
    assert saved.report_json is not None
    assert len(saved.entities) > 0


def test_api_post_image_and_get_saved_report(client: TestClient):
    """Verifies POST /api/v1/analyses persists and GET /api/v1/analyses/{id} retrieves real report."""
    image_bytes = create_mock_medicine_image_bytes()

    # 1. Ingest image
    post_res = client.post(
        "/api/v1/analyses",
        files={"file": ("dolo_label.png", image_bytes, "image/png")},
    )
    assert post_res.status_code == 202
    post_data = post_res.json()
    assert "analysis_id" in post_data
    analysis_id = post_data["analysis_id"]

    # 2. Retrieve dynamic report by analysis_id (ML-033)
    get_res = client.get(f"/api/v1/analyses/{analysis_id}")
    assert get_res.status_code == 200
    report_data = get_res.json()

    assert report_data["analysis_id"] == analysis_id
    assert "status" in report_data
    assert "confidence" in report_data
    assert report_data["confidence"]["ocr_quality"] >= 0.0
    assert "product" in report_data
    assert len(report_data["active_ingredients"]) > 0
    assert "audit_hash" in report_data


def test_demo_scan_fallback_route(client: TestClient):
    """Verifies that static demo-scan remains accessible."""
    res = client.get("/api/v1/analyses/demo-scan")
    assert res.status_code == 200
    data = res.json()
    assert data["analysis_id"] == "demo-scan"
    assert data["product"]["detected_name"] == "Dolo 650"


def test_list_analyses_endpoint(client: TestClient):
    """Verifies GET /api/v1/analyses returns history summaries (ML-047, ML-048)."""
    res = client.get("/api/v1/analyses?limit=10")
    assert res.status_code == 200
    data = res.json()
    assert isinstance(data, list)
    if len(data) > 0:
        first = data[0]
        assert "analysis_id" in first
        assert "status" in first
        assert "detected_name" in first
        assert "created_at" in first


def test_api_post_text_analysis_and_retrieve_report(client: TestClient):
    """Verifies POST /api/v1/analyses/text handles damaged/cut strips via text search."""
    res = client.post("/api/v1/analyses/text", json={"query": "Telma 40"})
    assert res.status_code == 201
    data = res.json()
    assert "analysis_id" in data
    analysis_id = data["analysis_id"]

    # Verify report retrieval
    get_res = client.get(f"/api/v1/analyses/{analysis_id}")
    assert get_res.status_code == 200
    report = get_res.json()
    assert report["analysis_id"] == analysis_id
    assert report["product"]["detected_name"] == "Telma 40"
    assert any("Telmisartan" in ing["canonical_name"] for ing in report["active_ingredients"])
    assert report["confidence"]["ocr_quality"] == 1.0


@pytest.mark.asyncio
async def test_text_analysis_service_multi_salt(db_session: AsyncSession):
    """Verifies text processing resolves multi-ingredient products (e.g., Zerodol-SP)."""
    service = AnalysisPipelineService(db_session=db_session)
    report = await service.process_text(text_query="Zerodol-SP")

    assert isinstance(report, AnalysisResponse)
    assert report.product.detected_name == "Zerodol-SP"
    # Should resolve Aceclofenac, Paracetamol, Serratiopeptidase
    ingredient_names = [ing.canonical_name for ing in report.active_ingredients]
    assert "Aceclofenac" in ingredient_names
    assert "Paracetamol" in ingredient_names
    assert "Serratiopeptidase" in ingredient_names
    assert report.confidence.ocr_quality == 1.0
    assert len(report.safety_profile.contraindications) > 0



def test_patch_confirm_reverification_and_ownership(client: TestClient) -> None:
    """Verifies PATCH /confirm ownership guards, confidence recomputation, and audit preservation."""
    import asyncio
    import uuid
    from app.database.session import async_session_factory
    from app.models.analysis import Analysis
    from app.schemas.analysis import AnalysisResponse, MultidimensionalConfidence
    from app.schemas.common import VerificationState
    from app.schemas.product import ProductReport, SafetyProfile

    owner_headers = {"X-Session-ID": "sess-confirm-owner-01"}
    attacker_headers = {"X-Session-ID": "sess-confirm-attacker-02"}

    # 1. Missing analysis returns 404
    missing_resp = client.patch(
        "/api/v1/analyses/nonexistent-confirm-id/confirm",
        headers=owner_headers,
        json={"ingredients": [{"canonical_name": "Paracetamol", "strength_numeric": 650, "strength_unit": "mg"}]},
    )
    assert missing_resp.status_code == 404

    # 2. Unassigned legacy scan (session_id=None) returns 403
    legacy_id = f"legacy-confirm-{uuid.uuid4().hex[:8]}"
    legacy_report = AnalysisResponse(
        analysis_id=legacy_id,
        status=VerificationState.NEEDS_CONFIRMATION,
        processing_time_ms=10,
        confidence=MultidimensionalConfidence(
            ocr_quality=0.8,
            extraction_quality=0.4,
            identity_confidence=0.72,
            evidence_coverage=0.5,
        ),
        product=ProductReport(detected_name="Unknown Strip", dosage_form="Tablet", is_verified=False),
        safety_profile=SafetyProfile(purpose_summary="Unknown"),
        audit_hash="legacy-hash-123",
    )

    async def _seed_legacy():
        async with async_session_factory() as session:
            session.add(
                Analysis(
                    id=legacy_id,
                    session_id=None,
                    status=VerificationState.NEEDS_CONFIRMATION.value,
                    image_sha256="legacy-hash-123",
                    processing_time_ms=10,
                    confidence_aggregate=0.72,
                    model_version="v0.2.0-test",
                    report_json=legacy_report.model_dump_json(),
                )
            )
            await session.commit()

    asyncio.run(_seed_legacy())
    legacy_resp = client.patch(
        f"/api/v1/analyses/{legacy_id}/confirm",
        headers=owner_headers,
        json={"ingredients": [{"canonical_name": "Paracetamol", "strength_numeric": 500}]},
    )
    assert legacy_resp.status_code == 403

    # 3. Create owner scan and verify cross-session 403 + valid re-verification
    create_resp = client.post(
        "/api/v1/analyses/text",
        headers=owner_headers,
        json={"query": "Unknown Unmatched Salt 100mg"},
    )
    assert create_resp.status_code == 201
    analysis_id = create_resp.json()["analysis_id"]

    before_resp = client.get(f"/api/v1/analyses/{analysis_id}", headers=owner_headers)
    assert before_resp.status_code == 200
    before_data = before_resp.json()

    # Cross-session must fail with 403
    forbidden_resp = client.patch(
        f"/api/v1/analyses/{analysis_id}/confirm",
        headers=attacker_headers,
        json={"ingredients": [{"canonical_name": "Paracetamol", "strength_numeric": 650}]},
    )
    assert forbidden_resp.status_code == 403

    # Unknown salt must NOT force VERIFIED
    unverified_resp = client.patch(
        f"/api/v1/analyses/{analysis_id}/confirm",
        headers=owner_headers,
        json={"ingredients": [{"canonical_name": "Xyznonexistentsalt999", "strength_numeric": 250, "strength_unit": "mg"}]},
    )
    assert unverified_resp.status_code == 200
    assert unverified_resp.json()["status"] == VerificationState.UNABLE_TO_VERIFY.value

    # Confirmed Paracetamol 650 mg re-grounds cleanly and preserves audit_hash/ocr_metadata
    confirm_resp = client.patch(
        f"/api/v1/analyses/{analysis_id}/confirm",
        headers=owner_headers,
        json={
            "ingredients": [
                {
                    "canonical_name": "Paracetamol",
                    "strength_numeric": 650,
                    "strength_unit": "mg",
                    "basis": "per tablet",
                }
            ],
            "product_name": "Dolo 650",
        },
    )
    assert confirm_resp.status_code == 200
    confirmed = confirm_resp.json()
    assert confirmed["audit_hash"] == before_data["audit_hash"]
    assert confirmed["ocr_metadata"] == before_data["ocr_metadata"]
    assert confirmed["active_ingredients"][0]["canonical_name"] == "Paracetamol"
    assert confirmed["active_ingredients"][0]["strength"]["numeric_value"] == 650.0
    assert confirmed["confidence"]["identity_confidence"] >= 0.90
    assert confirmed["status"] in (
        VerificationState.VERIFIED.value,
        VerificationState.PARTIALLY_VERIFIED.value,
    )

    # Persisted state survives subsequent GET
    after_resp = client.get(f"/api/v1/analyses/{analysis_id}", headers=owner_headers)
    assert after_resp.status_code == 200
    assert after_resp.json()["active_ingredients"][0]["canonical_name"] == "Paracetamol"
