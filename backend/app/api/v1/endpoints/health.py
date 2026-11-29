"""Service health and liveness probe endpoint."""

from typing import Dict
from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.database.session import get_db

router = APIRouter()


@router.get("", response_model=Dict[str, str])
async def check_health(
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, str]:
    """Returns application health, database connectivity, and environment mode."""
    db_state = "connected"
    app_status = "healthy"
    try:
        await db.execute(text("SELECT 1"))
    except Exception:
        db_state = "unavailable"
        app_status = "degraded"
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE

    return {
        "status": app_status,
        "database": db_state,
        "service": settings.PROJECT_NAME,
        "environment": settings.ENVIRONMENT,
        "version": "0.1.0",
    }
