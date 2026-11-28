"""Tests for CORS origin lockdown, HTTP security headers, and sanitized 500 error handling."""

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import _build_cors_config, create_application


def test_cors_rejects_untrusted_and_allows_trusted_origins(client: TestClient) -> None:
    """Verifies default CORS policy allows configured origins and rejects untrusted origins."""
    trusted = client.get(
        "/api/v1/health",
        headers={"Origin": "http://localhost:3000"},
    )
    assert trusted.status_code == 200
    assert trusted.headers.get("access-control-allow-origin") == "http://localhost:3000"

    untrusted = client.get(
        "/api/v1/health",
        headers={"Origin": "https://evil-attacker.example"},
    )
    assert untrusted.status_code == 200
    assert "access-control-allow-origin" not in untrusted.headers

    preflight_untrusted = client.options(
        "/api/v1/health",
        headers={
            "Origin": "https://evil-attacker.example",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert preflight_untrusted.status_code == 400
    assert "access-control-allow-origin" not in preflight_untrusted.headers


def test_cors_wildcard_subdomain_compilation_is_strict(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verifies wildcard host patterns compile to anchored subdomain regexes and reject bare wildcards."""
    exact, regex = _build_cors_config(["http://localhost:3000", "https://*.vercel.app", "*"])
    assert exact == ["http://localhost:3000"]
    assert regex is not None
    assert regex != ".*"

    monkeypatch.setattr(
        settings,
        "CORS_ORIGINS",
        ["http://localhost:3000", "https://*.vercel.app", "*"],
    )
    app = create_application()
    local_client = TestClient(app)

    allowed_sub = local_client.get(
        "/api/v1/health",
        headers={"Origin": "https://med-lens-preview.vercel.app"},
    )
    assert allowed_sub.headers.get("access-control-allow-origin") == "https://med-lens-preview.vercel.app"

    for bad_origin in (
        "https://evilvercel.app",
        "https://vercel.app.evil.com",
        "http://med-lens.vercel.app",
        "https://evil.com",
    ):
        res = local_client.get("/api/v1/health", headers={"Origin": bad_origin})
        assert "access-control-allow-origin" not in res.headers


def test_security_headers_present_and_hsts_only_in_production(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verifies security headers are attached on every response and HSTS is enabled in production."""
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    dev_res = client.get("/api/v1/health")
    assert dev_res.status_code == 200
    assert dev_res.headers.get("x-content-type-options") == "nosniff"
    assert dev_res.headers.get("x-frame-options") == "DENY"
    assert dev_res.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
    assert dev_res.headers.get("permissions-policy") == "camera=(self), microphone=()"
    assert dev_res.headers.get("x-xss-protection") == "0"
    assert "strict-transport-security" not in dev_res.headers

    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    prod_res = client.get("/api/v1/health")
    assert prod_res.status_code == 200
    assert prod_res.headers.get("strict-transport-security") == "max-age=31536000; includeSubDomains"


def test_unhandled_exception_returns_sanitized_error_response() -> None:
    """Verifies unhandled exceptions return sanitized 500 ErrorResponse with CORS and security headers."""
    app = create_application()

    @app.get("/_test/boom")
    async def _boom():
        raise RuntimeError("sensitive internal db connection string password123")

    test_client = TestClient(app, raise_server_exceptions=False)
    res = test_client.get("/_test/boom", headers={"Origin": "http://localhost:3000"})
    assert res.status_code == 500
    assert res.headers.get("access-control-allow-origin") == "http://localhost:3000"
    assert res.headers.get("x-content-type-options") == "nosniff"
    assert res.headers.get("x-frame-options") == "DENY"
    assert res.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
    assert res.headers.get("permissions-policy") == "camera=(self), microphone=()"
    assert res.headers.get("x-xss-protection") == "0"
    body = res.json()
    assert body["error_code"] == "ERR_INTERNAL_SERVER_ERROR"
    assert body["message"] == "An unexpected internal error occurred."
    assert body.get("details") is None
    assert "timestamp" in body
    assert "password123" not in res.text
    assert "RuntimeError" not in res.text

    # Untrusted origin on 500 must not receive Access-Control-Allow-Origin
    untrusted_res = test_client.get("/_test/boom", headers={"Origin": "https://evil.example"})
    assert untrusted_res.status_code == 500
    assert "access-control-allow-origin" not in untrusted_res.headers

