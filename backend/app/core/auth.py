"""User identity, Firebase authentication, and session-based access control per Blueprint Section 07 (ML-046)."""

from __future__ import annotations

import base64
import json
import logging
import re
import threading
from typing import Any, Dict, Optional
from fastapi import Header, HTTPException, status

from app.models.analysis import Analysis
from app.core.config import settings

logger = logging.getLogger(__name__)

# Strict regex pattern for session tokens to prevent header injection or SQL tampering
SESSION_TOKEN_PATTERN = re.compile(r"^[a-zA-Z0-9_\-\.]{8,128}$")

# Optional Google OAuth2 public-cert Firebase JWT verifier (zero-ADC / lightweight Render path)
try:
    import requests as _requests
    from google.auth.exceptions import DefaultCredentialsError
    from google.auth.transport import requests as google_auth_requests
    from google.oauth2 import id_token as google_id_token
    HAS_GOOGLE_AUTH = True
except ImportError:
    HAS_GOOGLE_AUTH = False
    _requests = None  # type: ignore[assignment]
    DefaultCredentialsError = None  # type: ignore[assignment,misc]
    google_auth_requests = None  # type: ignore[assignment]
    google_id_token = None  # type: ignore[assignment]

# Optional firebase_admin SDK (when full service-account ADC is configured)
try:
    import firebase_admin
    from firebase_admin import auth as firebase_auth
    HAS_FIREBASE = True
    if not firebase_admin._apps and hasattr(settings, "FIREBASE_PROJECT_ID") and settings.FIREBASE_PROJECT_ID:
        try:
            firebase_admin.initialize_app(options={"projectId": settings.FIREBASE_PROJECT_ID})
        except Exception as e:
            logger.debug(f"Firebase Admin auto-init notice: {e}")
except ImportError:
    HAS_FIREBASE = False

_GOOGLE_AUTH_REQUEST: Any = None
_GOOGLE_AUTH_LOCK = threading.Lock()


def _get_google_auth_request() -> Any:
    """Returns a cached google.auth.transport.requests.Request backed by a pooled Session."""
    global _GOOGLE_AUTH_REQUEST
    if _GOOGLE_AUTH_REQUEST is None and google_auth_requests is not None:
        with _GOOGLE_AUTH_LOCK:
            if _GOOGLE_AUTH_REQUEST is None:
                session = _requests.Session() if _requests is not None else None
                _GOOGLE_AUTH_REQUEST = google_auth_requests.Request(session=session)
    return _GOOGLE_AUTH_REQUEST


def _verify_with_google_public_certs(token: str) -> Optional[str]:
    """Cryptographically verifies a Firebase JWT signature using Google's public X.509 certs."""
    if not HAS_GOOGLE_AUTH or google_id_token is None or not settings.FIREBASE_PROJECT_ID:
        return None
    req = _get_google_auth_request()
    if req is None:
        return None
    decoded = google_id_token.verify_firebase_token(
        token,
        req,
        audience=settings.FIREBASE_PROJECT_ID,
    )
    if decoded:
        return decoded.get("user_id") or decoded.get("sub") or decoded.get("uid")
    return None


def _is_jwt_format(token: str) -> bool:
    """Returns True if token is a 3-part dot-separated JWT with a JSON object header or payload."""
    parts = token.split(".")
    if len(parts) != 3:
        return False
    for segment in parts[:2]:
        try:
            padded = segment + "=" * (-len(segment) % 4)
            decoded = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8"))
            if isinstance(decoded, dict):
                return True
        except Exception:
            continue
    return False


def _extract_firebase_uid(token: str) -> Optional[str]:
    """Extracts UID from a Firebase ID token (JWT format: header.payload.signature)."""
    parts = token.split(".")
    if len(parts) != 3:
        return None

    # 1. Try cryptographic verification via firebase-admin when initialized
    if HAS_FIREBASE and firebase_admin._apps:
        try:
            decoded = firebase_auth.verify_id_token(token)
            return decoded.get("uid") or decoded.get("sub")
        except Exception as exc:
            is_missing_adc = (
                DefaultCredentialsError is not None and isinstance(exc, DefaultCredentialsError)
            ) or "default credentials were not found" in str(exc).lower()

            if is_missing_adc and HAS_GOOGLE_AUTH and settings.FIREBASE_PROJECT_ID:
                try:
                    return _verify_with_google_public_certs(token)
                except Exception as pub_exc:
                    logger.warning(f"Firebase public-cert token verification failed: {pub_exc}")
                    return None

            logger.warning(f"Firebase token signature verification failed: {exc}")
            # Never fall through to unsigned decoding when Firebase verification fails
            return None

    # 2. Standalone cryptographic verification via Google public certs (works even without firebase-admin)
    env_name = getattr(settings, "ENVIRONMENT", "development").lower()
    is_local_dev = env_name in {"development", "dev", "local", "test"}

    if HAS_GOOGLE_AUTH and google_id_token is not None and settings.FIREBASE_PROJECT_ID:
        try:
            return _verify_with_google_public_certs(token)
        except Exception as pub_exc:
            logger.warning(f"Firebase public-cert verification failed: {pub_exc}")
            if not is_local_dev:
                return None

    # 3. Never trust unverified JWT payloads outside local development/test
    if not is_local_dev:
        logger.warning("Rejecting unverified JWT token in %s environment", env_name)
        return None

    # 4. Development/test fallback: decode unsigned test JWTs only in non-production mode
    try:
        payload_b64 = parts[1] + "=" * (-len(parts[1]) % 4)
        payload = json.loads(base64.urlsafe_b64decode(payload_b64).decode("utf-8"))
        uid = payload.get("user_id") or payload.get("sub") or payload.get("uid")
        if uid and isinstance(uid, str):
            return uid
    except Exception as exc:
        logger.warning(f"Could not parse token payload: {exc}")

    return None


def get_current_session(
    x_session_id: Optional[str] = Header(None, alias="X-Session-ID"),
    authorization: Optional[str] = Header(None),
) -> str:
    """Extracts, validates, and normalizes caller session token or Firebase user ID."""
    token: Optional[str] = None

    if isinstance(authorization, str) and authorization.strip().lower().startswith("bearer "):
        bearer_val = authorization.strip()[7:].strip()
        if bearer_val and _is_jwt_format(bearer_val):
            extracted_uid = _extract_firebase_uid(bearer_val)
            if extracted_uid:
                return extracted_uid
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired authentication token.",
                headers={"WWW-Authenticate": "Bearer"},
            )
        token = bearer_val
    elif isinstance(x_session_id, str) and x_session_id.strip():
        token = x_session_id.strip()

    if not token:
        # Default anonymous session for unauthenticated public clients
        return "default-session"

    if _is_jwt_format(token):
        extracted = _extract_firebase_uid(token)
        if extracted:
            return extracted
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Validate syntax against pattern
    if not SESSION_TOKEN_PATTERN.match(token):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid session credential format. Must be 8-128 alphanumeric/hyphen characters.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Outside local dev/test, isolate unverified X-Session-ID / opaque tokens into an
    # anonymous namespace so callers can never spoof a verified Firebase UID.
    env_name = getattr(settings, "ENVIRONMENT", "development").lower()
    if env_name not in {"development", "dev", "local", "test"}:
        return f"anon:{token}"

    return token


def _assert_session_ownership(
    owner_session_id: Optional[str],
    caller_session_id: Optional[str],
    detail: str,
    allow_unassigned: bool = True,
) -> None:
    """Shared helper enforcing session isolation when a resource has an owning session."""
    if not owner_session_id:
        if allow_unassigned:
            return
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=detail,
        )

    effective_session = caller_session_id or "default-session"
    if owner_session_id != effective_session:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=detail,
        )


def verify_analysis_ownership(analysis: Analysis, session_id: Optional[str]) -> None:
    """Enforces access control boundary: prevents cross-session retrieval of private scans."""
    _assert_session_ownership(
        analysis.session_id,
        session_id,
        "Access denied: This scan analysis is private and belongs to another user session.",
        allow_unassigned=(analysis.id == "demo-scan"),
    )


def verify_feedback_ownership(feedback_doc: Dict[str, Any], session_id: Optional[str]) -> None:
    """Enforces access control boundary: prevents cross-session access or mutation of private feedback."""
    _assert_session_ownership(
        feedback_doc.get("session_id"),
        session_id,
        "Access denied: This feedback entry belongs to another user session.",
        allow_unassigned=False,
    )
