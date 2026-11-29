"""Account-level privacy and data-deletion endpoints."""

from typing import Dict
from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import (
    HAS_FIREBASE,
    _is_jwt_format,
    get_current_session,
    token_revocation_store,
)
from app.database.mongodb import mongo_feedback_repo
from app.database.session import get_db
from app.repositories.analysis_repository import AnalysisRepository

router = APIRouter()


@router.delete("/data", response_model=Dict[str, int])
async def delete_all_account_data(
    authorization: str | None = Header(None),
    session_id: str = Depends(get_current_session),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, int]:
    """Deletes all scans and feedback associated with the authenticated caller's session/UID."""
    if not session_id or session_id == "default-session":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Authentication required to delete account data.",
        )

    deleted_analyses = await AnalysisRepository(db).delete_by_session(session_id)
    deleted_feedback = await mongo_feedback_repo.delete_by_session(session_id)

    # Auto-revoke verified Firebase JWTs upon account data deletion
    is_jwt_bearer = (
        isinstance(authorization, str)
        and authorization.strip().lower().startswith("bearer ")
        and _is_jwt_format(authorization.strip()[7:].strip())
    )
    if is_jwt_bearer and not session_id.startswith("anon:"):
        token_revocation_store.revoke_uid(session_id)
        if HAS_FIREBASE:
            try:
                from firebase_admin import auth as firebase_auth
                firebase_auth.revoke_refresh_tokens(session_id)
            except Exception:
                pass

    return {
        "deleted_analyses": deleted_analyses,
        "deleted_feedback": deleted_feedback,
    }
