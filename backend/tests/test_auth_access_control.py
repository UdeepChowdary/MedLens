"""Tests for User Identity, Session Authentication, and Access Control (ML-046)."""

import base64
import io
import json
from types import SimpleNamespace
from PIL import Image
import pytest
from fastapi.testclient import TestClient
from fastapi import HTTPException

from app.core import auth as auth_module
from app.core.auth import _extract_firebase_uid, get_current_session, verify_analysis_ownership
from app.models.analysis import Analysis


def create_test_image_bytes() -> bytes:
    """Creates a minimal valid RGB PNG for test uploads."""
    img = Image.new("RGB", (200, 100), color=(255, 255, 255))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


# ============================================================================
# 1. Unit Tests for Session Token Parsing and Security Validation
# ============================================================================

def test_session_token_validation_success():
    """Verifies that valid alphanumeric and hyphenated session tokens are accepted."""
    valid_tokens = [
        "session-12345678",
        "sess_9876543210abcdef",
        "user-session.v1.alpha",
        "12345678-abcd-ef01-2345-6789abcdef01",
    ]
    for token in valid_tokens:
        extracted = get_current_session(x_session_id=token)
        assert extracted == token

    # Test Bearer header format
    bearer_extracted = get_current_session(authorization="Bearer valid-token-123456")
    assert bearer_extracted == "valid-token-123456"

    # Test default fallback when no credentials provided
    assert get_current_session() == "default-session"


def test_session_token_validation_rejection():
    """Verifies that malformed, too short, or injection-like tokens trigger HTTP 401."""
    malformed_tokens = [
        "short",  # < 8 chars
        "session with spaces 123",
        "' OR '1'='1",
        "<script>alert(1)</script>",
        "token; DROP TABLE analyses;--",
        "x" * 150,  # > 128 chars
    ]
    for bad_token in malformed_tokens:
        with pytest.raises(HTTPException) as exc_info:
            get_current_session(x_session_id=bad_token)
        assert exc_info.value.status_code == 401


# ============================================================================
# 2. Integration Tests for Session Ownership and Cross-Session Isolation
# ============================================================================

def test_analysis_creation_tagged_with_session(client: TestClient):
    """Verifies that creating an analysis tags the record with the caller's session ID."""
    session_id = "session-test-creator-001"
    image_bytes = create_test_image_bytes()

    res = client.post(
        "/api/v1/analyses",
        files={"file": ("test_label.png", image_bytes, "image/png")},
        headers={"X-Session-ID": session_id},
    )
    assert res.status_code == 202
    analysis_id = res.json()["analysis_id"]

    # Verify that creator can retrieve the record
    get_res = client.get(
        f"/api/v1/analyses/{analysis_id}",
        headers={"X-Session-ID": session_id},
    )
    assert get_res.status_code == 200
    assert get_res.json()["analysis_id"] == analysis_id


def test_session_history_isolation(client: TestClient):
    """Verifies that list_analyses isolates records strictly between sessions."""
    sess_a = "session-user-a-11111"
    sess_b = "session-user-b-22222"
    image_bytes = create_test_image_bytes()

    # User A creates a scan
    res_a = client.post(
        "/api/v1/analyses",
        files={"file": ("label_a.png", image_bytes, "image/png")},
        headers={"X-Session-ID": sess_a},
    )
    id_a = res_a.json()["analysis_id"]

    # User B creates a scan
    res_b = client.post(
        "/api/v1/analyses",
        files={"file": ("label_b.png", image_bytes, "image/png")},
        headers={"X-Session-ID": sess_b},
    )
    id_b = res_b.json()["analysis_id"]

    # Query history as User A
    list_a = client.get("/api/v1/analyses", headers={"X-Session-ID": sess_a}).json()
    ids_seen_by_a = {item["analysis_id"] for item in list_a}
    assert id_a in ids_seen_by_a, "User A should see their own scan"
    assert id_b not in ids_seen_by_a, "User A must NOT see User B's scan"

    # Query history as User B
    list_b = client.get("/api/v1/analyses", headers={"X-Session-ID": sess_b}).json()
    ids_seen_by_b = {item["analysis_id"] for item in list_b}
    assert id_b in ids_seen_by_b, "User B should see their own scan"
    assert id_a not in ids_seen_by_b, "User B must NOT see User A's scan"


def test_cross_session_retrieval_forbidden(client: TestClient):
    """Verifies that User B receives HTTP 403 Forbidden when attempting to access User A's private scan."""
    sess_owner = "session-owner-alpha-99"
    sess_intruder = "session-intruder-beta-88"
    image_bytes = create_test_image_bytes()

    # Owner creates scan
    create_res = client.post(
        "/api/v1/analyses",
        files={"file": ("owner_label.png", image_bytes, "image/png")},
        headers={"X-Session-ID": sess_owner},
    )
    scan_id = create_res.json()["analysis_id"]

    # Intruder attempts to fetch owner's scan
    intruder_res = client.get(
        f"/api/v1/analyses/{scan_id}",
        headers={"X-Session-ID": sess_intruder},
    )
    assert intruder_res.status_code == 403
    assert "Access denied" in intruder_res.json()["detail"]

    # Unauthenticated client (default-session) also blocked
    anon_res = client.get(f"/api/v1/analyses/{scan_id}")
    assert anon_res.status_code == 403

    # Legitimate owner can access successfully
    owner_res = client.get(
        f"/api/v1/analyses/{scan_id}",
        headers={"X-Session-ID": sess_owner},
    )
    assert owner_res.status_code == 200
    assert owner_res.json()["analysis_id"] == scan_id


def test_legacy_public_scan_backward_compatibility(client: TestClient):
    """Verifies that demo-scan or unassigned legacy scans remain accessible without 403."""
    res_default = client.get("/api/v1/analyses/demo-scan")
    assert res_default.status_code == 200

    res_custom = client.get(
        "/api/v1/analyses/demo-scan",
        headers={"X-Session-ID": "session-any-user-777"},
    )
    assert res_custom.status_code == 200


def test_malformed_session_header_endpoint_rejection(client: TestClient):
    """Verifies that endpoints reject injection or illegal session IDs with HTTP 401."""
    res = client.get(
        "/api/v1/analyses",
        headers={"X-Session-ID": "' OR 1=1 --"},
    )
    assert res.status_code == 401
    assert "Invalid session credential format" in res.json()["detail"]


def _make_unsigned_jwt(payload: dict) -> str:
    """Helper to build a 3-part unsigned JWT for security regression tests."""
    def _b64(obj: dict) -> str:
        raw = json.dumps(obj, separators=(",", ":")).encode("utf-8")
        return base64.urlsafe_b64encode(raw).decode("utf-8").rstrip("=")

    header = {"alg": "RS256", "typ": "JWT"}
    return f"{_b64(header)}.{_b64(payload)}.forgedsignaturevalue"


def test_forged_jwt_rejected_when_firebase_verify_fails(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    """Forged 3-part JWTs must be rejected with 401 when Firebase verify_id_token fails (never base64-decoded)."""
    forged_short = _make_unsigned_jwt({"sub": "victim-uid-short"})
    forged_long = _make_unsigned_jwt({"sub": "victim-uid-long", "padding": "a" * 120})

    def _raise_invalid(_token: str):
        raise ValueError("Invalid token signature")

    monkeypatch.setattr(auth_module, "HAS_FIREBASE", True)
    monkeypatch.setattr(auth_module, "firebase_admin", SimpleNamespace(_apps=[object()]), raising=False)
    monkeypatch.setattr(auth_module, "firebase_auth", SimpleNamespace(verify_id_token=_raise_invalid), raising=False)

    for forged in (forged_short, forged_long):
        assert _extract_firebase_uid(forged) is None
        with pytest.raises(HTTPException) as exc_info:
            get_current_session(authorization=f"Bearer {forged}")
        assert exc_info.value.status_code == 401

        res = client.get(
            "/api/v1/analyses",
            headers={"Authorization": f"Bearer {forged}"},
        )
        assert res.status_code == 401


def test_unverified_jwt_rejected_in_production(monkeypatch: pytest.MonkeyPatch):
    """In production, unsigned 3-part JWTs must never be trusted even if Firebase Admin is inactive."""
    forged_jwt = _make_unsigned_jwt({"sub": "prod-forged-uid"})
    monkeypatch.setattr(auth_module, "HAS_FIREBASE", False)
    monkeypatch.setattr(auth_module.settings, "ENVIRONMENT", "production")

    assert _extract_firebase_uid(forged_jwt) is None
    with pytest.raises(HTTPException) as exc_info:
        get_current_session(authorization=f"Bearer {forged_jwt}")
    assert exc_info.value.status_code == 401

    # Non-production fallback still works when Firebase verification is inactive
    monkeypatch.setattr(auth_module.settings, "ENVIRONMENT", "development")
    assert _extract_firebase_uid(forged_jwt) == "prod-forged-uid"
    assert get_current_session(authorization=f"Bearer {forged_jwt}") == "prod-forged-uid"


def test_default_session_does_not_leak_private_scans(client: TestClient):
    """Anonymous default-session callers must never see other sessions' scans in GET /api/v1/analyses."""
    sess_a = "session-private-leak-check-a"
    image_bytes = create_test_image_bytes()

    res_a = client.post(
        "/api/v1/analyses",
        files={"file": ("private_a.png", image_bytes, "image/png")},
        headers={"X-Session-ID": sess_a},
    )
    assert res_a.status_code == 202
    id_a = res_a.json()["analysis_id"]

    # Create a default-session scan as well to verify default-session sees its own, not User A's
    res_def = client.post(
        "/api/v1/analyses",
        files={"file": ("anon_def.png", image_bytes, "image/png")},
    )
    assert res_def.status_code == 202
    id_def = res_def.json()["analysis_id"]

    anon_list = client.get("/api/v1/analyses").json()
    anon_ids = {item["analysis_id"] for item in anon_list}
    assert id_def in anon_ids
    assert id_a not in anon_ids, "default-session must NOT see User A's private scan"


def test_personalize_cross_session_forbidden(client: TestClient):
    """POST /api/v1/personalize must return 403 when targeting another session's analysis_id."""
    sess_owner = "session-pers-owner-111"
    sess_intruder = "session-pers-intruder-222"
    image_bytes = create_test_image_bytes()

    create_res = client.post(
        "/api/v1/analyses",
        files={"file": ("pers_owner.png", image_bytes, "image/png")},
        headers={"X-Session-ID": sess_owner},
    )
    assert create_res.status_code == 202
    scan_id = create_res.json()["analysis_id"]

    payload = {
        "analysis_id": scan_id,
        "allergies": ["Penicillin"],
        "conditions": [],
    }

    intruder_res = client.post(
        "/api/v1/personalize",
        json=payload,
        headers={"X-Session-ID": sess_intruder},
    )
    assert intruder_res.status_code == 403

    anon_res = client.post("/api/v1/personalize", json=payload)
    assert anon_res.status_code == 403

    owner_res = client.post(
        "/api/v1/personalize",
        json=payload,
        headers={"X-Session-ID": sess_owner},
    )
    assert owner_res.status_code == 200


def test_feedback_cross_session_isolation(client: TestClient):
    """Feedback documents must be isolated per session across list, get, update, and delete."""
    sess_owner = "session-fb-owner-111"
    sess_intruder = "session-fb-intruder-222"

    create_res = client.post(
        "/api/v1/feedback",
        json={
            "medicine_name": "Metformin 500mg",
            "rating": 5,
            "comment": "Private session feedback entry.",
            "category": "accuracy",
        },
        headers={"X-Session-ID": sess_owner},
    )
    assert create_res.status_code == 201
    feedback_id = create_res.json()["id"]

    # Intruder and default-session must not see owner's feedback in list
    intruder_list = client.get("/api/v1/feedback", headers={"X-Session-ID": sess_intruder}).json()
    assert all(item["id"] != feedback_id for item in intruder_list)

    anon_list = client.get("/api/v1/feedback").json()
    assert all(item["id"] != feedback_id for item in anon_list)

    # Intruder cannot read, update, or delete owner's feedback
    assert client.get(f"/api/v1/feedback/{feedback_id}", headers={"X-Session-ID": sess_intruder}).status_code == 403
    assert client.put(
        f"/api/v1/feedback/{feedback_id}",
        json={"rating": 1},
        headers={"X-Session-ID": sess_intruder},
    ).status_code == 403
    assert client.delete(f"/api/v1/feedback/{feedback_id}", headers={"X-Session-ID": sess_intruder}).status_code == 403

    # Owner can read, update, and delete their own feedback
    assert client.get(f"/api/v1/feedback/{feedback_id}", headers={"X-Session-ID": sess_owner}).status_code == 200
    assert client.put(
        f"/api/v1/feedback/{feedback_id}",
        json={"rating": 4},
        headers={"X-Session-ID": sess_owner},
    ).status_code == 200
    assert client.delete(f"/api/v1/feedback/{feedback_id}", headers={"X-Session-ID": sess_owner}).status_code == 204


def test_delete_analysis_ownership_and_lifecycle(client: TestClient):
    """Verifies owner can delete a scan (204 -> 404), cross-session delete returns 403, and missing returns 404."""
    sess_owner = "session-del-owner-111"
    sess_intruder = "session-del-intruder-222"
    image_bytes = create_test_image_bytes()

    create_res = client.post(
        "/api/v1/analyses",
        files={"file": ("delete_me.png", image_bytes, "image/png")},
        headers={"X-Session-ID": sess_owner},
    )
    assert create_res.status_code == 202
    scan_id = create_res.json()["analysis_id"]

    # Cross-session caller receives 403 and scan remains accessible to owner
    intruder_del = client.delete(
        f"/api/v1/analyses/{scan_id}",
        headers={"X-Session-ID": sess_intruder},
    )
    assert intruder_del.status_code == 403
    assert client.get(f"/api/v1/analyses/{scan_id}", headers={"X-Session-ID": sess_owner}).status_code == 200

    # Missing ID returns 404 ERR_ANALYSIS_NOT_FOUND
    missing_del = client.delete(
        "/api/v1/analyses/non-existent-delete-id-999",
        headers={"X-Session-ID": sess_owner},
    )
    assert missing_del.status_code == 404
    assert missing_del.json()["error_code"] == "ERR_ANALYSIS_NOT_FOUND"

    # Owner deletes scan -> 204, subsequent GET returns 404
    owner_del = client.delete(
        f"/api/v1/analyses/{scan_id}",
        headers={"X-Session-ID": sess_owner},
    )
    assert owner_del.status_code == 204
    assert client.get(f"/api/v1/analyses/{scan_id}", headers={"X-Session-ID": sess_owner}).status_code == 404
    owner_list = client.get("/api/v1/analyses", headers={"X-Session-ID": sess_owner}).json()
    assert all(item["analysis_id"] != scan_id for item in owner_list)


@pytest.mark.asyncio
async def test_delete_unassigned_public_analysis_forbidden(client: TestClient, db_session):
    """Unassigned/public scans (session_id=None) must never be deleted by callers (403)."""
    import uuid
    public_id = str(uuid.uuid4())
    db_session.add(
        Analysis(
            id=public_id,
            session_id=None,
            status="verified",
            image_sha256="0" * 64,
        )
    )
    await db_session.commit()

    del_res = client.delete(
        f"/api/v1/analyses/{public_id}",
        headers={"X-Session-ID": "session-any-caller-123"},
    )
    assert del_res.status_code == 403

    # Also verify anonymous default-session caller cannot delete unassigned public scan
    anon_del = client.delete(f"/api/v1/analyses/{public_id}")
    assert anon_del.status_code == 403


def test_strict_default_session_disabled_and_anon_isolation(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
):
    """When ALLOW_DEFAULT_SESSION_FALLBACK=False, missing credentials return 401 and guest sess_<uuid> isolates cleanly."""
    monkeypatch.setattr(auth_module.settings, "ALLOW_DEFAULT_SESSION_FALLBACK", False)
    monkeypatch.setattr(auth_module.settings, "ENVIRONMENT", "production")

    # Missing credentials rejected with 401 on private/write routes, while demo-scan stays public
    assert client.get("/api/v1/analyses").status_code == 401
    assert client.post("/api/v1/analyses/text", json={"query": "Dolo 650"}).status_code == 401
    assert client.get("/api/v1/analyses/demo-scan").status_code == 200

    # Distinct guest sess_<uuid> tokens isolate into anon:<token> namespace
    sess_guest_1 = "sess_11111111-1111-4111-8111-111111111111"
    sess_guest_2 = "sess_22222222-2222-4222-8222-222222222222"
    assert get_current_session(x_session_id=sess_guest_1) == f"anon:{sess_guest_1}"

    res_1 = client.post(
        "/api/v1/analyses/text",
        json={"query": "Dolo 650"},
        headers={"X-Session-ID": sess_guest_1},
    )
    assert res_1.status_code == 201
    scan_id = res_1.json()["analysis_id"]

    # Cross-session guest receives 403; owner sees scan
    assert client.get(f"/api/v1/analyses/{scan_id}", headers={"X-Session-ID": sess_guest_2}).status_code == 403
    assert client.get(f"/api/v1/analyses/{scan_id}", headers={"X-Session-ID": sess_guest_1}).status_code == 200

    # Legacy default-session cannot wipe account data
    monkeypatch.setattr(auth_module.settings, "ALLOW_DEFAULT_SESSION_FALLBACK", True)
    assert client.delete("/api/v1/account/data").status_code == 403


def test_token_revocation_store_and_auth_revoke_endpoint(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
):
    """POST /api/v1/auth/revoke and DELETE /api/v1/account/data revoke prior JWTs by iat."""
    import time as _time

    auth_module.token_revocation_store.reset()
    now = _time.time()
    old_jwt = _make_unsigned_jwt({"sub": "uid-revoke-test-1", "iat": now - 30})
    fresh_jwt = _make_unsigned_jwt({"sub": "uid-revoke-test-1", "iat": now + 30})

    monkeypatch.setattr(auth_module, "HAS_FIREBASE", False)
    monkeypatch.setattr(auth_module, "HAS_GOOGLE_AUTH", False)
    monkeypatch.setattr(auth_module.settings, "ENVIRONMENT", "development")

    try:
        # Before revocation, old_jwt is valid
        assert client.get("/api/v1/analyses", headers={"Authorization": f"Bearer {old_jwt}"}).status_code == 200

        # Opaque session cannot call /auth/revoke (401)
        assert client.post("/api/v1/auth/revoke", headers={"X-Session-ID": "sess_12345678"}).status_code == 401

        # Revoke via verified Bearer JWT
        rev_res = client.post("/api/v1/auth/revoke", headers={"Authorization": f"Bearer {old_jwt}"})
        assert rev_res.status_code == 200
        assert rev_res.json()["status"] == "revoked"
        assert rev_res.json()["revoked"] is True

        # Prior JWT (iat <= revoked_at) is now rejected with 401
        assert client.get("/api/v1/analyses", headers={"Authorization": f"Bearer {old_jwt}"}).status_code == 401

        # Freshly issued JWT (iat > revoked_at) succeeds
        assert client.get("/api/v1/analyses", headers={"Authorization": f"Bearer {fresh_jwt}"}).status_code == 200
    finally:
        auth_module.token_revocation_store.reset()


def test_public_cert_verification_runs_without_firebase_admin(monkeypatch):
    """Verifies standalone Google public-cert verification works in production without firebase_admin."""
    import base64
    import json
    from types import SimpleNamespace
    import app.core.auth as auth_mod

    header = base64.urlsafe_b64encode(json.dumps({"alg": "RS256"}).encode()).decode().rstrip("=")
    payload = base64.urlsafe_b64encode(json.dumps({"sub": "victim-uid"}).encode()).decode().rstrip("=")
    sample_jwt = f"{header}.{payload}.sig"

    monkeypatch.setattr(auth_mod, "HAS_FIREBASE", False)
    monkeypatch.setattr(auth_mod, "HAS_GOOGLE_AUTH", True)
    monkeypatch.setattr(auth_mod.settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(auth_mod.settings, "FIREBASE_PROJECT_ID", "medlens-8e318")

    # 1. Valid cryptographic verification returns UID and reuses cached request session
    monkeypatch.setattr(
        auth_mod,
        "google_id_token",
        SimpleNamespace(verify_firebase_token=lambda tok, req, audience: {"sub": "verified-prod-uid"}),
    )
    assert get_current_session(authorization=f"Bearer {sample_jwt}") == "verified-prod-uid"
    assert auth_mod._get_google_auth_request() is auth_mod._get_google_auth_request()

    # 2. Failed public-cert verification in production rejects with 401 (never decodes unsigned payload)
    def _reject_jwt(tok, req, audience):
        raise ValueError("Invalid signature")

    monkeypatch.setattr(
        auth_mod,
        "google_id_token",
        SimpleNamespace(verify_firebase_token=_reject_jwt),
    )
    with pytest.raises(HTTPException) as exc_info:
        get_current_session(authorization=f"Bearer {sample_jwt}")
    assert exc_info.value.status_code == 401


def test_production_x_session_id_isolated_from_firebase_uid(monkeypatch):
    """In non-local environments, opaque X-Session-ID cannot spoof a verified Firebase UID."""
    import app.core.auth as auth_mod

    monkeypatch.setattr(auth_mod.settings, "ENVIRONMENT", "production")
    spoofed = get_current_session(x_session_id="victimFirebaseUid123456")
    assert spoofed == "anon:victimFirebaseUid123456"
    assert spoofed != "victimFirebaseUid123456"


def test_unassigned_feedback_access_forbidden():
    """Feedback documents without an owning session_id must be rejected on ownership check."""
    import app.core.auth as auth_mod

    with pytest.raises(HTTPException) as exc_info:
        auth_mod.verify_feedback_ownership({"id": "fb-legacy", "session_id": None}, "session-caller-123")
    assert exc_info.value.status_code == 403



