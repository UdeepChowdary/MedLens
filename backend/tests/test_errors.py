"""Tests for domain error handling and structured error responses."""

import io
from PIL import Image
import pytest
from fastapi.testclient import TestClient

from app.main import create_application
from app.services.analysis_service import AnalysisPipelineService


def _valid_png_bytes() -> bytes:
    img = Image.new("RGB", (120, 80), color=(255, 255, 255))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_404_error_structure(client: TestClient) -> None:
    """Verifies that AnalysisNotFoundError returns structured JSON error contract."""
    response = client.get("/api/v1/analyses/non-existent-uuid-1234")
    assert response.status_code == 404
    data = response.json()
    assert "error_code" in data
    assert data["error_code"] == "ERR_ANALYSIS_NOT_FOUND"
    assert "message" in data
    assert "non-existent-uuid-1234" in data["message"]
    assert "timestamp" in data


def test_upload_rejects_unsupported_format(client: TestClient) -> None:
    """Verifies that uploading a non-image file is rejected with 400 and structured error."""
    response = client.post(
        "/api/v1/analyses",
        files={"file": ("test.txt", b"plain text content", "text/plain")},
    )
    assert response.status_code == 400
    data = response.json()
    assert data["error_code"] == "ERR_IMAGE_VALIDATION_FAILED"
    assert "Unsupported file format" in data["message"]


def test_corrupt_image_upload_rejected_with_400(client: TestClient) -> None:
    """Verifies corrupt header-only PNG payloads are rejected cleanly with 400 rather than returning 202."""
    corrupt_png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 100
    response = client.post(
        "/api/v1/analyses",
        files={"file": ("corrupt.png", corrupt_png, "image/png")},
    )
    assert response.status_code == 400
    data = response.json()
    assert data["error_code"] == "ERR_IMAGE_VALIDATION_FAILED"


def test_valid_image_upload_accepted(client: TestClient) -> None:
    """Verifies that well-formed image payload returns 202 Accepted with analysis ID."""
    response = client.post(
        "/api/v1/analyses",
        files={"file": ("label.png", _valid_png_bytes(), "image/png")},
    )
    assert response.status_code == 202
    data = response.json()
    assert "analysis_id" in data
    assert data["status"] == "received"


def test_unexpected_server_crash_propagates_to_500_not_202(monkeypatch: pytest.MonkeyPatch) -> None:
    """Genuine unexpected crashes in POST /api/v1/analyses must return 500, not 202 Accepted."""
    async def _crash(*_args, **_kwargs):
        raise RuntimeError("Simulated database outage")

    monkeypatch.setattr(AnalysisPipelineService, "process_image", _crash)

    app = create_application()
    with TestClient(app, raise_server_exceptions=False, headers={"X-OCR-Engine": "mock"}) as local_client:
        response = local_client.post(
            "/api/v1/analyses",
            files={"file": ("label.png", _valid_png_bytes(), "image/png")},
        )
    assert response.status_code == 500
    body = response.json()
    assert body["error_code"] == "ERR_INTERNAL_SERVER_ERROR"
    assert "Simulated database outage" not in response.text
