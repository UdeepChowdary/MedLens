"""Un-mocked real-photo OCR evaluation & abstention suite (@pytest.mark.ocr_real).

Evaluates real configured OCR engines (Tesseract / PaddleOCR) against the curated
medicine packaging photographs in `frontend/public/samples/` without `X-OCR-Engine: mock`.
"""

from __future__ import annotations

import io
import json
import os
from pathlib import Path
import re
from typing import Any, Dict, List

from PIL import Image
import pytest
from fastapi.testclient import TestClient

from app.services.analysis_service import AnalysisPipelineService
from app.services.image_processing.preprocessor import ImagePreprocessor
from app.services.ocr.dispatcher import OCRDispatcher
from app.services.ocr.paddle_engine import PaddleOCREngine
from app.services.ocr.tesseract_engine import TesseractOCREngine


BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_DIR.parent
SAMPLES_GT_PATH = BACKEND_DIR / "data" / "eval" / "samples_ground_truth.json"

CORE_SUBSET_FILES = [
    "allegra_120.jpg",
    "augmentin_625.jpg",
    "betaloc_25.jpg",
    "dolo_650.jpg",
    "zerodol_sp.jpg",
]


def _load_ground_truth() -> List[Dict[str, Any]]:
    payload = json.loads(SAMPLES_GT_PATH.read_text(encoding="utf-8"))
    return list(payload["samples"])


def _normalized_tokens(text: str) -> set[str]:
    return set(re.findall(r"[a-z0-9]+", text.lower()))


def _fuzzy_token_present(expected: str, ocr_tokens: set[str], ocr_text_lower: str) -> bool:
    if expected in ocr_text_lower or expected in ocr_tokens:
        return True
    # Allow single-character OCR substitution tolerance (e.g. Porocetamol vs Paracetamol)
    if len(expected) >= 6:
        prefix = expected[:4]
        suffix = expected[-3:]
        if any(tok.startswith(prefix) or tok.endswith(suffix) for tok in ocr_tokens if len(tok) >= 5):
            return True
    return False


def _select_real_engine():
    tess = TesseractOCREngine()
    if tess.is_available():
        return tess
    paddle = PaddleOCREngine()
    if paddle.is_available():
        return paddle
    pytest.skip("Neither Tesseract nor PaddleOCR binary/runtime is available in this environment.")


@pytest.mark.ocr_real
def test_samples_ground_truth_manifest_complete() -> None:
    """All 18 curated sample packaging photos must exist on disk and match ground truth metadata."""
    samples = _load_ground_truth()
    assert len(samples) == 18
    for entry in samples:
        img_path = REPO_ROOT / "frontend" / "public" / "samples" / entry["file_name"]
        assert img_path.is_file(), f"Missing sample photo: {img_path}"
        assert entry["expected_ingredients"], f"Empty expected_ingredients for {entry['file_name']}"
        assert entry["expected_ocr_tokens"], f"Empty expected_ocr_tokens for {entry['file_name']}"


@pytest.mark.ocr_real
def test_real_ocr_sample_recall_without_mocks() -> None:
    """Runs real Tesseract/PaddleOCR + ImagePreprocessor on real packaging photos and enforces recall."""
    engine = _select_real_engine()
    preprocessor = ImagePreprocessor()
    samples = _load_ground_truth()

    # Tesseract runs all 18 photos in a few seconds; on CPU-only PaddleOCR run full 18 when requested
    run_full = isinstance(engine, TesseractOCREngine) or os.getenv("MEDLENS_OCR_EVAL_FULL") == "1"
    target_samples = samples if run_full else [s for s in samples if s["file_name"] in CORE_SUBSET_FILES]

    evaluated = 0
    brand_hits = 0
    clinical_or_brand_hits = 0
    token_recalls: List[float] = []

    for entry in target_samples:
        img_path = REPO_ROOT / "frontend" / "public" / "samples" / entry["file_name"]
        preprocessed = preprocessor.process(img_path.read_bytes())
        if isinstance(engine, TesseractOCREngine):
            result = engine.extract_text(
                image_bytes=preprocessed.processed_bytes,
                pil_image=preprocessed.pil_image,
                np_array=preprocessed.np_array,
                fallback_pil_image=preprocessed.raw_pil_image,
            )
        else:
            result = engine.extract_text(
                image_bytes=preprocessed.processed_bytes,
                pil_image=preprocessed.pil_image,
                np_array=preprocessed.np_array,
            )
        assert result.engine_name != "mock"
        assert result.full_text.strip(), f"Real OCR returned empty text for {entry['file_name']}"

        ocr_lower = result.full_text.lower()
        ocr_tokens = _normalized_tokens(result.full_text)
        expected_tokens = [tok.lower() for tok in entry["expected_ocr_tokens"]]
        matched = sum(1 for tok in expected_tokens if _fuzzy_token_present(tok, ocr_tokens, ocr_lower))
        token_recalls.append(matched / max(1, len(expected_tokens)))

        brand_stem = entry["brand_name"].split()[0].split("-")[0].lower()
        brand_found = _fuzzy_token_present(brand_stem, ocr_tokens, ocr_lower)
        ingredient_found = any(
            _fuzzy_token_present(ing.split()[0].lower(), ocr_tokens, ocr_lower)
            for ing in entry["expected_ingredients"]
        )
        if brand_found:
            brand_hits += 1
        if brand_found or ingredient_found:
            clinical_or_brand_hits += 1
        evaluated += 1

    assert evaluated >= 5
    mean_recall = sum(token_recalls) / len(token_recalls)
    brand_rate = brand_hits / evaluated
    clinical_or_brand_rate = clinical_or_brand_hits / evaluated
    min_brand_rate = 0.80 if isinstance(engine, PaddleOCREngine) else 0.60
    assert clinical_or_brand_rate >= 0.85, (
        f"Real OCR clinical/brand detection {clinical_or_brand_hits}/{evaluated} ({clinical_or_brand_rate:.2f}) < 0.85"
    )
    assert brand_rate >= min_brand_rate, f"Real OCR brand detection {brand_hits}/{evaluated} ({brand_rate:.2f}) < {min_brand_rate:.2f}"
    assert mean_recall >= 0.60, f"Real OCR mean expected-token recall {mean_recall:.2f} < 0.60"


@pytest.mark.ocr_real
@pytest.mark.asyncio
async def test_real_ocr_blank_and_blurry_abstention(db_session) -> None:
    """Real OCR pipeline must abstain safely on blank/smooth images instead of hallucinating drugs."""
    engine = _select_real_engine()
    dispatcher = OCRDispatcher(
        engines={engine.name: engine},
        preference_order=[engine.name],
    )
    service = AnalysisPipelineService(db_session=db_session, ocr_dispatcher=dispatcher)

    blank = Image.new("RGB", (320, 180), color=(240, 240, 240))
    buf = io.BytesIO()
    blank.save(buf, format="PNG")

    report = await service.process_image(
        raw_bytes=buf.getvalue(),
        session_id="ocr-real-abstention-test",
        requested_ocr_engine=engine.name,
    )
    assert report.ocr_metadata is not None
    assert report.ocr_metadata.is_mock is False
    assert report.ocr_metadata.engine_name == engine.name
    assert len(report.active_ingredients) == 0
    assert report.status.value == "unable_to_verify"
    assert report.confidence.identity_confidence == 0.0


@pytest.mark.ocr_real
def test_raw_client_unmocked_api_analysis_roundtrip(raw_client: TestClient) -> None:
    """POST /api/v1/analyses via raw_client (no X-OCR-Engine: mock) uses a real OCR engine."""
    _select_real_engine()
    dolo_path = REPO_ROOT / "frontend" / "public" / "samples" / "dolo_650.jpg"
    headers = {"X-Session-ID": "sess-real-ocr-roundtrip"}

    post_res = raw_client.post(
        "/api/v1/analyses",
        files={"file": ("dolo_650.jpg", dolo_path.read_bytes(), "image/jpeg")},
        headers=headers,
    )
    assert post_res.status_code == 202
    analysis_id = post_res.json()["analysis_id"]

    report_res = raw_client.get(f"/api/v1/analyses/{analysis_id}", headers=headers)
    assert report_res.status_code == 200
    report = report_res.json()
    assert report["ocr_metadata"]["is_mock"] is False
    assert report["ocr_metadata"]["engine_name"] in {"tesseract", "paddleocr"}
    assert len(report["active_ingredients"]) >= 1
    assert any("Paracetamol" in ing["canonical_name"] for ing in report["active_ingredients"])
