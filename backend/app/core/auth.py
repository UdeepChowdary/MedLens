"""User identity, Firebase authentication, and session-based access control per Blueprint Section 07 (ML-046)."""

from __future__ import annotations

import base64
import json
import logging
import re
import threading
import time
from typing import Any, Dict, Optional, Tuple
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


class TokenRevocationStore:
    """Bounded in-memory + optional Redis store tracking per-UID token revocation timestamps."""

    def __init__(self, max_entries: int = 10_000):
        self._max_entries = max_entries
        self._revoked_after: Dict[str, Tuple[float, float]] = {}  # uid -> (revoked_at_epoch, expires_at_epoch)
        self._lock = threading.Lock()
        self._redis_client: Any = None

    def _get_redis(self):
        redis_url = getattr(settings, "REDIS_URL", None)
        if not redis_url:
            return None
        if self._redis_client is None:
            try:
                import redis as sync_redis
                self._redis_client = sync_redis.from_url(redis_url, decode_responses=True, socket_timeout=0.3)
            except Exception as exc:
                logger.warning("Redis token revocation client init failed: %s", exc)
                return None
        return self._redis_client

    def revoke_uid(self, uid: str, ttl_seconds: int = 3600) -> float:
        """Marks all JWTs for `uid` issued at or before now as revoked."""
        now = time.time()
        expires_at = now + max(60, ttl_seconds)
        with self._lock:
            if len(self._revoked_after) >= self._max_entries:
                expired = [k for k, (_, exp) in self._revoked_after.items() if exp <= now]
                for k in expired:
                    del self._revoked_after[k]
                while len(self._revoked_after) >= self._max_entries:
                    del self._revoked_after[next(iter(self._revoked_after))]
            self._revoked_after[uid] = (now, expires_at)

        r = self._get_redis()
        if r is not None:
            try:
                r.setex(f"medlens:revoked_uid:{uid}", max(60, ttl_seconds), str(now))
            except Exception as exc:
                logger.warning("Redis revoke_uid write failed (using local store): %s", exc)
        return now

    def is_revoked(self, uid: Optional[str], issued_at: Optional[float]) -> bool:
        """Returns True if `uid` was revoked at or after the token's `iat` timestamp."""
        if not uid:
            return False
        now = time.time()
        revoked_at: Optional[float] = None

        with self._lock:
            entry = self._revoked_after.get(uid)
            if entry is not None:
                rev_ts, exp_ts = entry
                if exp_ts <= now:
                    del self._revoked_after[uid]
                else:
                    revoked_at = rev_ts

        if revoked_at is None:
            r = self._get_redis()
            if r is not None:
                try:
                    raw = r.get(f"medlens:revoked_uid:{uid}")
                    if raw is not None:
                        revoked_at = float(raw)
                except Exception as exc:
                    logger.warning("Redis is_revoked read failed: %s", exc)

        if revoked_at is None:
            return False
        if issued_at is None:
            return True
        return float(issued_at) <= revoked_at

    def reset(self) -> None:
        with self._lock:
            self._revoked_after.clear()


token_revocation_store = TokenRevocationStore()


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
        uid = decoded.get("user_id") or decoded.get("sub") or decoded.get("uid")
        if uid and token_revocation_store.is_revoked(uid, decoded.get("iat")):
            raise ValueError("Firebase token has been revoked")
        return uid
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
            try:
                decoded = firebase_auth.verify_id_token(token, check_revoked=True)
            except TypeError:
                decoded = firebase_auth.verify_id_token(token)
            uid = decoded.get("uid") or decoded.get("sub")
            if uid and token_revocation_store.is_revoked(uid, decoded.get("iat")):
                logger.warning("Rejected revoked Firebase token for uid=%s", uid)
                return None
            return uid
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
            if token_revocation_store.is_revoked(uid, payload.get("iat")):
                return None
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
        if getattr(settings, "ALLOW_DEFAULT_SESSION_FALLBACK", True):
            return "default-session"
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication or session token required.",
            headers={"WWW-Authenticate": "Bearer"},
        )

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


def get_optional_session(
    x_session_id: Optional[str] = Header(None, alias="X-Session-ID"),
    authorization: Optional[str] = Header(None),
) -> Optional[str]:
    """Optional session resolver returning None when no credentials are supplied."""
    has_auth = isinstance(authorization, str) and bool(authorization.strip())
    has_sid = isinstance(x_session_id, str) and bool(x_session_id.strip())
    if not has_auth and not has_sid:
        return "default-session" if getattr(settings, "ALLOW_DEFAULT_SESSION_FALLBACK", True) else None
    return get_current_session(x_session_id=x_session_id, authorization=authorization)


def get_verified_uid(
    authorization: Optional[str] = Header(None),
) -> str:
    """Strict dependency requiring a verified Firebase Bearer JWT (never opaque guest sessions)."""
    if not isinstance(authorization, str) or not authorization.strip().lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Verified Bearer Firebase token required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    bearer_val = authorization.strip()[7:].strip()
    if not bearer_val or not _is_jwt_format(bearer_val):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Verified Bearer Firebase token required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    uid = _extract_firebase_uid(bearer_val)
    if not uid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid, expired, or revoked Firebase token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return uid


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
