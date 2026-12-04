"""Contract tests for async job failure propagation, X-Request-ID tracing, and account privacy."""

from __future__ import annotations

import json
import uuid

from fastapi.testclient import TestClient
import pytest

from app.main import create_application


def test_request_id_propagates_across_200_404_422_and_500() -> None:
    """Verifies X-Request-ID is echoed/generated consistently across success and error responses."""
    app = create_application()

    @app.get("/_test/crash_req_id")
    async def _crash():
        raise RuntimeError("boom")

    local_client = TestClient(app, raise_server_exceptions=False)

    r200 = local_client.get("/api/v1/health", headers={"X-Request-ID": "trace-200"})
    assert r200.status_code == 200
    assert r200.headers.get("x-request-id") == "trace-200"

    r404 = local_client.get("/api/v1/analyses/does-not-exist-999", headers={"X-Request-ID": "trace-404"})
    assert r404.status_code == 404
    assert r404.headers.get("x-request-id") == "trace-404"

    r422 = local_client.post("/api/v1/feedback", json={}, headers={"X-Request-ID": "trace-422"})
    assert r422.status_code == 422
    assert r422.headers.get("x-request-id") == "trace-422"

    r500 = local_client.get("/_test/crash_req_id", headers={"X-Request-ID": "trace-500"})
    assert r500.status_code == 500
    assert r500.headers.get("x-request-id") == "trace-500"

    r_auto = local_client.get("/api/v1/health")
    assert r_auto.status_code == 200
    assert r_auto.headers.get("x-request-id")


def test_async_scan_background_failure_emits_failed_stage_via_sse_and_status(client: TestClient) -> None:
    """Verifies corrupt image accepted into ?async_mode=true transitions cleanly to failed stage."""
    # Valid PNG magic bytes (>= 12 bytes) with truncated/corrupt body so background preprocessor fails
    corrupt_png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 16
    sess = f"sess-async-fail-{uuid.uuid4().hex[:8]}"

    post_res = client.post(
        "/api/v1/analyses?async_mode=true",
        files={"file": ("corrupt.png", corrupt_png, "image/png")},
        headers={"X-Session-ID": sess},
    )
    assert post_res.status_code == 202
    scan_id = post_res.json()["analysis_id"]

    sse_res = client.get(f"/api/v1/analyses/{scan_id}/stream", headers={"X-Session-ID": sess})
    assert sse_res.status_code == 200
    events = [
        json.loads(line[len("data: "):])
        for line in sse_res.text.split("\n\n")
        if line.startswith("data: ")
    ]
    assert len(events) >= 1
    assert events[-1]["stage"] == "failed"
    assert events[-1]["error_detail"]

    status_res = client.get(f"/api/v1/analyses/{scan_id}/status", headers={"X-Session-ID": sess})
    assert status_res.status_code == 200
    assert status_res.json()["stage"] == "failed"
    assert status_res.json()["status"] == "failed"
    assert status_res.json()["error_detail"]


@pytest.mark.asyncio
async def test_concurrent_scan_burst_isolates_sessions() -> None:
    """Verifies concurrent /analyses uploads succeed cleanly and preserve strict session ownership."""
    import asyncio
    import io
    import httpx
    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGB", (64, 64), color=(255, 255, 255)).save(buf, format="PNG")
    valid_png = buf.getvalue()

    app = create_application()
    transport = httpx.ASGITransport(app=app)
    sessions = [f"sess-burst-{i}-{uuid.uuid4().hex[:8]}" for i in range(4)]

    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as async_client:
        responses = await asyncio.gather(
            *[
                async_client.post(
                    "/api/v1/analyses",
                    files={"file": (f"strip_{i}.png", valid_png, "image/png")},
                    headers={"X-Session-ID": sess, "X-OCR-Engine": "mock"},
                )
                for i, sess in enumerate(sessions)
            ]
        )

        assert all(res.status_code == 202 for res in responses)
        scan_ids = [res.json()["analysis_id"] for res in responses]
        assert len(set(scan_ids)) == len(sessions)

        for idx, (scan_id, owner_sess) in enumerate(zip(scan_ids, sessions)):
            owner_get = await async_client.get(
                f"/api/v1/analyses/{scan_id}",
                headers={"X-Session-ID": owner_sess},
            )
            assert owner_get.status_code == 200

            other_sess = sessions[(idx + 1) % len(sessions)]
            cross_get = await async_client.get(
                f"/api/v1/analyses/{scan_id}",
                headers={"X-Session-ID": other_sess},
            )
            assert cross_get.status_code == 403
