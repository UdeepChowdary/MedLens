"""Authentication session and token-revocation endpoints."""

from typing import Dict
from fastapi import APIRouter, Depends

from app.core.auth import HAS_FIREBASE, get_verified_uid, token_revocation_store

router = APIRouter()


@router.post("/revoke", response_model=Dict[str, object])
async def revoke_current_token(
    uid: str = Depends(get_verified_uid),
) -> Dict[str, object]:
    """Revokes all active Firebase ID tokens for the verified caller UID."""
    revoked_at = token_revocation_store.revoke_uid(uid)
    if HAS_FIREBASE:
        try:
            from firebase_admin import auth as firebase_auth
            firebase_auth.revoke_refresh_tokens(uid)
        except Exception:
            pass
    return {"status": "revoked", "revoked": True, "uid": uid, "revoked_at": revoked_at}
