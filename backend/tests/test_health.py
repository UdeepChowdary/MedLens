"""Tests for health probe and openapi endpoints."""

from fastapi.testclient import TestClient


def test_health_check(client: TestClient) -> None:
    """Verifies that GET /api/v1/health returns 200 OK and valid status."""
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert "service" in data
    assert "version" in data


def test_openapi_available(client: TestClient) -> None:
    """Verifies that OpenAPI documentation schema is registered."""
    response = client.get("/api/v1/openapi.json")
    assert response.status_code == 200
    schema = response.json()
    assert "paths" in schema
    assert "/api/v1/health" in schema["paths"]
    assert "/api/v1/analyses" in schema["paths"]
    assert "/api/v1/products/search" in schema["paths"]
    assert "/api/v1/comparisons" in schema["paths"]



def test_readiness_endpoint_returns_ready(client: TestClient) -> None:
    """Verifies GET /api/v1/health/ready inspects DB seeding, OCR, and vector store."""
    response = client.get("/api/v1/health/ready")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ready"
    checks = data["checks"]
    assert checks["database"]["status"] == "ok"
    assert checks["database"]["ingredients_seeded"] > 0
    assert checks["vector_store"]["status"] == "ok"
    assert checks["vector_store"]["chunks_loaded"] > 0


def test_sentry_event_pii_scrubber() -> None:
    """Verifies Sentry before_send scrubber masks auth headers, session IDs, and Gemini API keys."""
    from app.core.logging import scrub_sentry_event

    raw_event = {
        "request": {
            "headers": {
                "Authorization": "Bearer super-secret-jwt",
                "X-Session-ID": "sess-private-123",
                "X-Gemini-API-Key": "AIzaSySecretHeaderKey",
                "Content-Type": "application/json",
            },
            "query_string": "gemini_api_key=AIzaSySecretQueryKey&q=paracetamol",
        },
        "extra": {
            "gemini_api_key": "AIzaSyExtraSecret",
            "safe_metric": 42,
        },
        "user": {
            "id": "uid-1",
            "email": "patient@example.com",
        },
    }

    scrubbed = scrub_sentry_event(raw_event)
    headers = scrubbed["request"]["headers"]
    assert headers["Authorization"] == "[Filtered]"
    assert headers["X-Session-ID"] == "[Filtered]"
    assert headers["X-Gemini-API-Key"] == "[Filtered]"
    assert headers["Content-Type"] == "application/json"
    assert "AIzaSySecretQueryKey" not in scrubbed["request"]["query_string"]
    assert "q=paracetamol" in scrubbed["request"]["query_string"]
    assert scrubbed["extra"]["gemini_api_key"] == "[Filtered]"
    assert scrubbed["extra"]["safe_metric"] == 42
    assert scrubbed["user"]["email"] == "[Filtered]"


def test_readiness_error_does_not_leak_exception_details(monkeypatch) -> None:
    """Verifies /health/ready returns coarse status='error' without internal DB credentials/hostnames."""
    import asyncio
    import json
    from app.api.v1.endpoints import health as health_ep

    class BrokenSession:
        async def execute(self, *args, **kwargs):
            raise RuntimeError("postgresql://secret_user:secret_pass@internal-host:5432/prod_db unreachable")

    resp = asyncio.run(health_ep.check_readiness(db=BrokenSession()))
    assert resp.status_code == 503
    payload = json.loads(resp.body.decode("utf-8"))
    assert payload["status"] == "not_ready"
    assert payload["checks"]["database"] == {"status": "error"}
    assert "secret_pass" not in resp.body.decode("utf-8")
    assert "internal-host" not in resp.body.decode("utf-8")


def test_deferred_startup_unblocks_health_probe(monkeypatch) -> None:
    """Verifies DEFER_STARTUP_INIT allows /api/v1/health to respond immediately while init runs."""
    import asyncio
    import threading
    from app import main as app_main

    gate = threading.Event()
    finished = threading.Event()

    async def slow_init() -> None:
        while not gate.is_set():
            await asyncio.sleep(0.01)
        finished.set()

    monkeypatch.setattr(app_main.settings, "DEFER_STARTUP_INIT", True)
    monkeypatch.setattr(app_main, "_initialize_runtime_state", slow_init)

    deferred_app = app_main.create_application()
    with TestClient(deferred_app) as test_client:
        health_res = test_client.get("/api/v1/health")
        assert health_res.status_code == 200
        assert not finished.is_set()
        gate.set()

    assert deferred_app.state.startup_task is None
