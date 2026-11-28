"""User identity, Firebase authentication, and session-based access control per Blueprint Section 07 (ML-046)."""

from __future__ import annotations

import base64
import json
import logging
import re
from typing import Any, Dict, Optional
from fastapi import Header, HTTPException, status

from app.models.analysis import Analysis
from app.core.config import settings

logger = logging.getLogger(__name__)

# Strict regex pattern for session tokens to prevent header injection or SQL tampering
SESSION_TOKEN_PATTERN = re.compile(r"^[a-zA-Z0-9_\-\.]{8,128}$")

# Attempt optional firebase_admin import
try:
    import firebase_admin
    from firebase_admin import auth as firebase_auth
    from google.auth.exceptions import DefaultCredentialsError
    from google.auth.transport import requests as google_auth_requests
    from google.oauth2 import id_token as google_id_token
    HAS_FIREBASE = True
    if not firebase_admin._apps and hasattr(settings, "FIREBASE_PROJECT_ID") and settings.FIREBASE_PROJECT_ID:
        try:
            firebase_admin.initialize_app(options={"projectId": settings.FIREBASE_PROJECT_ID})
        except Exception as e:
            logger.debug(f"Firebase Admin auto-init notice: {e}")
except ImportError:
    HAS_FIREBASE = False
    DefaultCredentialsError = None  # type: ignore[assignment,misc]
    google_auth_requests = None  # type: ignore[assignment]
    google_id_token = None  # type: ignore[assignment]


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

    # 1. Try cryptographic verification if firebase-admin has an initialized app
    if HAS_FIREBASE and firebase_admin._apps:
        try:
            decoded = firebase_auth.verify_id_token(token)
            return decoded.get("uid") or decoded.get("sub")
        except Exception as exc:
            # When running without local GCP Application Default Credentials, verify the
            # Firebase JWT signature cryptographically using Google's public X.509 certs.
            is_missing_adc = (
                DefaultCredentialsError is not None and isinstance(exc, DefaultCredentialsError)
            ) or "default credentials were not found" in str(exc).lower()

            if is_missing_adc and google_id_token is not None and google_auth_requests is not None and settings.FIREBASE_PROJECT_ID:
                try:
                    decoded = google_id_token.verify_firebase_token(
                        token,
                        google_auth_requests.Request(),
                        audience=settings.FIREBASE_PROJECT_ID,
                    )
                    if decoded:
                        return decoded.get("user_id") or decoded.get("sub") or decoded.get("uid")
                except Exception as pub_exc:
                    logger.warning(f"Firebase public-cert token verification failed: {pub_exc}")
                    return None

            logger.warning(f"Firebase token signature verification failed: {exc}")
            # Never fall through to unsigned decoding when Firebase verification fails
            return None

    # 2. Never trust unverified JWT payloads in production
    if getattr(settings, "ENVIRONMENT", "development").lower() == "production":
        logger.warning("Rejecting unverified JWT token in production environment")
        return None

    # 3. Development/test fallback: decode unsigned test JWTs only when Firebase verification is inactive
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

    return token


def _assert_session_ownership(
    owner_session_id: Optional[str],
    caller_session_id: Optional[str],
    detail: str,
) -> None:
    """Shared helper enforcing session isolation when a resource has an owning session."""
    if not owner_session_id:
        return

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
    )


def verify_feedback_ownership(feedback_doc: Dict[str, Any], session_id: Optional[str]) -> None:
    """Enforces access control boundary: prevents cross-session access or mutation of private feedback."""
    _assert_session_ownership(
        feedback_doc.get("session_id"),
        session_id,
        "Access denied: This feedback entry belongs to another user session.",
    )
