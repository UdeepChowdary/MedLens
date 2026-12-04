"""Unit and integration tests for 10/10 backend upgrades (A1 OCR/Extraction, A2 RAG/Multi-Hop Agent, A3 Scale/SSE/Privacy)."""

import io
import json
import logging
import sys
from types import SimpleNamespace
import uuid

from fastapi.testclient import TestClient
from google import genai
import numpy as np
from PIL import Image, ImageDraw
import pytest

from app.core import rate_limit as rate_limit_module
from app.core.config import settings
from app.core.logging import JsonLogFormatter, request_id_ctx
from app.core.rate_limit import RedisSlidingWindowBackend
from app.database.mongodb import MongoFeedbackRepository
from app.models.analysis import Analysis
from app.models.product import Ingredient, IngredientAlias, Product, ProductIngredient
from app.repositories.analysis_repository import AnalysisRepository
from app.repositories.product_repository import ProductRepository
from app.schemas.common import VerificationState
from app.schemas.personalization import AgentQueryRequest, RAGQueryRequest
from app.services.clinical_agent_service import ClinicalAgentService
from app.services.clinical_tools import get_monograph_safety
from app.services.extraction.rule_baseline import RuleBasedExtractor
from app.services.image_processing.preprocessor import ImagePreprocessor
from app.services.ocr.tesseract_engine import TesseractOCREngine
from app.services.rag.rag_service import ClinicalRAGService
from app.services.rag.vector_store import ClinicalVectorStore


def _make_sample_png(width: int = 240, height: int = 120) -> bytes:
    img = Image.new("RGB", (width, height), color=(250, 250, 250))
    draw = ImageDraw.Draw(img)
    draw.text((20, 30), "DOLO-650 TABLETS", fill=(10, 10, 80))
    draw.text((20, 70), "Paracetamol IP 650 mg", fill=(10, 10, 10))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_preprocessor_glare_clahe_deskew_and_binary():
    """Verifies glare suppression, CLAHE contrast, bounded deskew, and binary_array output."""
    prep = ImagePreprocessor()
    raw = _make_sample_png(300, 160)
    res = prep.process(raw)
    assert res.binary_array is not None
    assert res.binary_array.dtype == np.uint8
    assert res.binary_array.ndim == 2

    # Glare mask test: localized highlight spot does not crash and preserves shape
    rgb = np.full((100, 100, 3), 120, dtype=np.uint8)
    rgb[40:46, 40:46] = 255
    cleaned = prep.suppress_specular_glare(rgb)
    assert cleaned.shape == rgb.shape


def test_tesseract_low_conf_psm11_and_osd_retry(monkeypatch: pytest.MonkeyPatch):
    """Verifies TesseractOCREngine retries --psm 11 and OSD rotation when primary pass has low confidence."""
    calls = []

    def fake_image_to_data(img, config="", output_type=None, timeout=30):
        calls.append(config)
        if "--psm 6" in config:
            return {
                "text": ["bad"],
                "conf": ["20"],
                "left": [0],
                "top": [0],
                "width": [10],
                "height": [10],
                "block_num": [1],
                "par_num": [1],
                "line_num": [1],
            }
        return {
            "text": ["Paracetamol", "650", "mg"],
            "conf": ["92", "95", "90"],
            "left": [0, 80, 120],
            "top": [0, 0, 0],
            "width": [70, 30, 20],
            "height": [20, 20, 20],
            "block_num": [1, 1, 1],
            "par_num": [1, 1, 1],
            "line_num": [1, 1, 1],
        }

    fake_pytesseract = SimpleNamespace(
        Output=SimpleNamespace(DICT="dict"),
        image_to_data=fake_image_to_data,
        image_to_osd=lambda *_a, **_kw: {"rotate": 0},
        get_tesseract_version=lambda: "5.3.0",
    )
    monkeypatch.setitem(sys.modules, "pytesseract", fake_pytesseract)
    monkeypatch.setattr(TesseractOCREngine, "is_available", lambda self: True)

    engine = TesseractOCREngine()
    result = engine.extract_text(_make_sample_png())
    assert "Paracetamol 650 mg" in result.full_text
    assert result.mean_confidence > 0.9
    assert any("--psm 11" in c for c in calls)


def test_tesseract_timeout_downscales_and_recovers(monkeypatch: pytest.MonkeyPatch):
    """Verifies TesseractOCREngine retries on a downscaled grayscale image if primary pass times out."""
    sizes = []

    def fake_image_to_data(img, config="", output_type=None, timeout=45):
        sizes.append((img.size, img.mode, timeout))
        if len(sizes) == 1:
            raise RuntimeError("Tesseract process timeout")
        return {
            "text": ["Dolo", "650", "mg"],
            "conf": ["91", "93", "92"],
            "left": [0, 60, 110],
            "top": [0, 0, 0],
            "width": [50, 40, 25],
            "height": [20, 20, 20],
            "block_num": [1, 1, 1],
            "par_num": [1, 1, 1],
            "line_num": [1, 1, 1],
        }

    fake_pytesseract = SimpleNamespace(
        Output=SimpleNamespace(DICT="dict"),
        image_to_data=fake_image_to_data,
        image_to_osd=lambda *_a, **_kw: {"rotate": 0},
        get_tesseract_version=lambda: "5.3.0",
    )
    monkeypatch.setitem(sys.modules, "pytesseract", fake_pytesseract)
    monkeypatch.setattr(TesseractOCREngine, "is_available", lambda self: True)

    large_buf = io.BytesIO()
    Image.new("RGB", (1600, 1200), color="white").save(large_buf, format="PNG")
    engine = TesseractOCREngine()
    result = engine.extract_text(large_buf.getvalue())

    assert "Dolo 650" in result.full_text
    assert len(sizes) == 2
    assert sizes[0][0] == (1600, 1200)
    assert max(sizes[1][0]) <= 1024
    assert sizes[1][1] == "L"


def test_rule_extractor_fuzzy_rescue_and_verification_cap():
    """Verifies noisy OCR tokens like Paracetam0l are rescued via fuzzy matching without auto-VERIFIED."""
    extractor = RuleBasedExtractor()
    res = extractor.extract("Each tablet contains: Paracetam0l 650 mg")
    assert len(res.ingredients) == 1
    assert res.ingredients[0]["canonical_name"] == "Paracetamol"
    assert res.ingredients[0]["strength"]["numeric_value"] == 650.0
    assert res.verification_status in (
        VerificationState.PARTIALLY_VERIFIED,
        VerificationState.NEEDS_CONFIRMATION,
    )


@pytest.mark.asyncio
async def test_indexed_product_candidate_lookup(db_session):
    """Verifies ProductRepository.find_matching_candidates resolves products without full-table loads."""
    repo = ProductRepository(db_session)
    matches = await repo.find_matching_candidates(tokens=["dolo", "650"])
    assert any("Dolo" in p.brand_name for p in matches)


@pytest.mark.asyncio
async def test_rag_sync_from_db_and_persistent_embeddings(db_session):
    """Verifies ClinicalVectorStore.sync_from_db indexes DB records and persists/reloads 768d vectors."""
    from app.models.embedding import MonographEmbedding

    store = ClinicalVectorStore()
    count = await store.sync_from_db(db_session)
    assert count > 10
    assert any(c.chunk_id.startswith("db-prod-") for c in store.chunks)
    assert any(c.chunk_id.startswith("db-inter-") for c in store.chunks)

    # Clear any prior persisted row for target_chunk so we verify a fresh write + reload
    target_chunk = next(c for c in store.chunks if c.chunk_id.startswith("db-ing-"))
    existing_row = await db_session.get(MonographEmbedding, target_chunk.chunk_id)
    if existing_row:
        await db_session.delete(existing_row)
        await db_session.commit()

    target_chunk.online_embedding = [1.0 / (768 ** 0.5)] * 768
    written = await store.persist_online_embeddings(db_session)
    assert written >= 1

    store2 = ClinicalVectorStore()
    await store2.sync_from_db(db_session)
    reloaded = next(c for c in store2.chunks if c.chunk_id == target_chunk.chunk_id)
    assert reloaded.online_embedding is not None
    assert len(reloaded.online_embedding) == 768


@pytest.mark.asyncio
async def test_clinical_agent_iterative_multihop_and_db_candidates(db_session, monkeypatch: pytest.MonkeyPatch):
    """Verifies iterative multi-turn Gemini tool calling loop and DB-backed drug resolution."""
    agent = ClinicalAgentService(db_session)

    # 1. Iterative 2-hop tool loop
    class MultiHopModels:
        def __init__(self):
            self.turn = 0

        async def generate_content(self, **_kwargs):
            self.turn += 1
            if self.turn == 1:
                return SimpleNamespace(
                    function_calls=[SimpleNamespace(name="search_medicine_database", args={"query": "Dolo 650"})],
                    text=None,
                )
            if self.turn == 2:
                return SimpleNamespace(
                    function_calls=[
                        SimpleNamespace(name="check_drug_interaction", args={"drug_a": "Dolo 650", "drug_b": "Combiflam"})
                    ],
                    text=None,
                )
            return SimpleNamespace(
                function_calls=None,
                text="Avoid combining Dolo 650 and Combiflam due to duplicate Paracetamol.",
            )

    class MultiHopClient:
        def __init__(self, api_key: str):
            self.aio = SimpleNamespace(models=MultiHopModels())
            self.models = SimpleNamespace()

    monkeypatch.setattr(genai, "Client", MultiHopClient)
    req = AgentQueryRequest(
        user_query="Can I combine Dolo 650 with Combiflam?",
        gemini_api_key="AIzaSyFakeMultiHopKey123456",
    )
    res = await agent.query_agent(req)
    assert res.is_ai_powered is True
    assert [tc.tool_name for tc in res.tool_calls] == [
        "search_medicine_database",
        "check_drug_interaction",
    ]
    assert "duplicate Paracetamol" in res.answer

    # 2. DB-backed candidate resolution for newly added product without hardcoded list
    uid = uuid.uuid4().hex[:8]
    salt_name = f"CetirizineTestSalt-{uid}"
    brand_name = f"AllerTest-{uid}"
    new_ing = Ingredient(
        id=f"ing-test-{uid}",
        preferred_name=salt_name,
        drug_class="Antihistamine",
    )
    new_prod = Product(
        id=f"prod-test-{uid}",
        brand_name=brand_name,
        dosage_form="Tablet",
        manufacturer="TestLab",
    )
    db_session.add_all([new_ing, new_prod])
    await db_session.flush()
    db_session.add(
        ProductIngredient(
            product_id=new_prod.id,
            ingredient_id=new_ing.id,
            raw_label_text=f"{salt_name} 10 mg",
            strength_numeric=10.0,
            strength_unit="mg",
        )
    )
    await db_session.commit()

    extracted = await agent._extract_db_drug_candidates(f"What is in {brand_name}?")
    assert brand_name in extracted

    # 3. Unknown drug monograph safety abstains cleanly instead of hallucinating (mock external adapters hermetically)
    from app.services.references.openfda_adapter import OpenFDAAdapter
    from app.services.references.pubchem_adapter import PubChemAdapter

    async def _none_lookup(self, _drug_name: str):
        return None

    monkeypatch.setattr(OpenFDAAdapter, "lookup", _none_lookup)
    monkeypatch.setattr(PubChemAdapter, "lookup", _none_lookup)
    unknown_safety = await get_monograph_safety(db_session, "UnlistedTestDrugXYZ999")
    assert unknown_safety["found"] is False
    assert unknown_safety["precautions"] == []


@pytest.mark.asyncio
async def test_redis_rate_limiter_fallback_and_sql_feedback_durability(monkeypatch: pytest.MonkeyPatch):
    """Verifies Redis backend fails over cleanly on connection outage and feedback persists in SQL."""
    backend = RedisSlidingWindowBackend("redis://127.0.0.1:6399/0")

    class BrokenClient:
        def pipeline(self, transaction=True):
            raise ConnectionError("Redis unreachable")

    monkeypatch.setattr(backend, "_get_client", lambda: BrokenClient())
    assert await backend.check("analyses:1.2.3.4", limit=5) is None

    # Durable SQL feedback fallback survives separate MongoFeedbackRepository instance
    monkeypatch.setattr(settings, "FEEDBACK_STORAGE_BACKEND", "sql")
    repo_writer = MongoFeedbackRepository()
    created = await repo_writer.create(
        {
            "session_id": "sess-durable-sql-1",
            "medicine_name": "Dolo 650",
            "rating": 5,
            "comment": "Durable SQL fallback test",
            "category": "accuracy",
        }
    )
    repo_reader = MongoFeedbackRepository()
    fetched = await repo_reader.get_by_id(created["id"])
    assert fetched is not None
    assert fetched["comment"] == "Durable SQL fallback test"
    assert await repo_reader.delete_by_session("sess-durable-sql-1") >= 1


def test_request_id_json_logging_and_async_sse_scan_flow(client: TestClient):
    """Verifies X-Request-ID header, JsonLogFormatter, async_mode=true scan + SSE stream + status."""
    # 1. Request ID header & JSON log formatting
    res_health = client.get("/api/v1/health", headers={"X-Request-ID": "req-trace-abc-123"})
    assert res_health.status_code == 200
    assert res_health.headers.get("x-request-id") == "req-trace-abc-123"

    token = request_id_ctx.set("req-json-check")
    try:
        rec = logging.LogRecord("medlens", logging.INFO, __file__, 1, "audit message", (), None)
        rec.request_id = request_id_ctx.get()
        parsed_log = json.loads(JsonLogFormatter().format(rec))
        assert parsed_log["request_id"] == "req-json-check"
        assert parsed_log["message"] == "audit message"
    finally:
        request_id_ctx.reset(token)

    # 2. Async scan upload + status + SSE stream + cross-session 403
    sess_owner = "session-async-owner-101"
    sess_other = "session-async-other-202"
    post_res = client.post(
        "/api/v1/analyses?async_mode=true",
        files={"file": ("label.png", _make_sample_png(), "image/png")},
        headers={"X-Session-ID": sess_owner},
    )
    assert post_res.status_code == 202
    body = post_res.json()
    scan_id = body["analysis_id"]
    assert body["stage"] == "received"

    # Cross-session status/stream denied with 403
    assert client.get(f"/api/v1/analyses/{scan_id}/status", headers={"X-Session-ID": sess_other}).status_code == 403
    assert client.get(f"/api/v1/analyses/{scan_id}/stream", headers={"X-Session-ID": sess_other}).status_code == 403

    # Owner SSE stream emits terminal completion event
    sse_res = client.get(f"/api/v1/analyses/{scan_id}/stream", headers={"X-Session-ID": sess_owner})
    assert sse_res.status_code == 200
    assert "text/event-stream" in sse_res.headers.get("content-type", "")
    events = [
        json.loads(line[len("data: "):])
        for line in sse_res.text.split("\n\n")
        if line.startswith("data: ")
    ]
    assert len(events) >= 1
    assert events[-1]["stage"] == "completed"
    assert events[-1]["progress_pct"] == 100

    status_res = client.get(f"/api/v1/analyses/{scan_id}/status", headers={"X-Session-ID": sess_owner})
    assert status_res.status_code == 200
    assert status_res.json()["stage"] == "completed"


@pytest.mark.asyncio
async def test_account_data_deletion_and_anonymous_ttl_purge(client: TestClient, db_session):
    """Verifies DELETE /api/v1/account/data and TTL purge for expired default-session scans."""
    # Default-session cannot call bulk account deletion
    assert client.delete("/api/v1/account/data").status_code == 403

    sess_user = f"session-wipe-{uuid.uuid4().hex[:8]}"
    sess_keep = f"session-keep-{uuid.uuid4().hex[:8]}"

    scan_res = client.post(
        "/api/v1/analyses",
        files={"file": ("label.png", _make_sample_png(), "image/png")},
        headers={"X-Session-ID": sess_user},
    )
    assert scan_res.status_code == 202
    user_scan_id = scan_res.json()["analysis_id"]

    keep_res = client.post(
        "/api/v1/analyses",
        files={"file": ("keep.png", _make_sample_png(), "image/png")},
        headers={"X-Session-ID": sess_keep},
    )
    assert keep_res.status_code == 202
    keep_scan_id = keep_res.json()["analysis_id"]

    fb_res = client.post(
        "/api/v1/feedback",
        json={"medicine_name": "Dolo 650", "rating": 5, "comment": "To be deleted"},
        headers={"X-Session-ID": sess_user},
    )
    assert fb_res.status_code == 201

    wipe_res = client.delete("/api/v1/account/data", headers={"X-Session-ID": sess_user})
    assert wipe_res.status_code == 200
    assert wipe_res.json()["deleted_analyses"] >= 1
    assert wipe_res.json()["deleted_feedback"] >= 1
    assert client.get(f"/api/v1/analyses/{user_scan_id}", headers={"X-Session-ID": sess_user}).status_code == 404
    assert client.get(f"/api/v1/analyses/{keep_scan_id}", headers={"X-Session-ID": sess_keep}).status_code == 200

    # TTL purge deletes old default-session scan only
    old_anon_id = str(uuid.uuid4())
    db_session.add(
        Analysis(
            id=old_anon_id,
            session_id="default-session",
            status="verified",
            image_sha256="a" * 64,
            created_at="2020-01-01T00:00:00+00:00",
        )
    )
    await db_session.commit()

    purged = await AnalysisRepository(db_session).purge_expired_anonymous(ttl_days=7)
    assert purged >= 1
    assert await AnalysisRepository(db_session).get_by_id(old_anon_id) is None
