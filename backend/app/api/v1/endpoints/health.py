"""Service health and liveness probe endpoint."""

from typing import Any, Dict
from fastapi import APIRouter, Depends, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.logging import logger
from app.database.session import get_db
from app.models.product import Ingredient
from app.services.ocr.dispatcher import OCRDispatcher
from app.services.rag.vector_store import clinical_vector_store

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


@router.get("/ready")
async def check_readiness(db: AsyncSession = Depends(get_db)) -> JSONResponse:
    """Deep readiness probe checking database connectivity/seeding, OCR availability, RAG store, and optional Redis."""
    checks: Dict[str, Any] = {}
    db_ok = False

    try:
        await db.execute(text("SELECT 1"))
        ing_res = await db.execute(select(func.count(Ingredient.id)))
        ingredient_count = int(ing_res.scalar() or 0)
        db_ok = ingredient_count > 0
        checks["database"] = {
            "status": "ok" if db_ok else "unseeded",
            "ingredients_seeded": ingredient_count,
        }
    except Exception as exc:
        logger.warning("Readiness DB check failed: %s", exc)
        checks["database"] = {"status": "error"}

    try:
        available_engines = OCRDispatcher().get_available_engines()
    except Exception as exc:
        logger.warning("Readiness OCR check failed: %s", exc)
        available_engines = []
    checks["ocr"] = {
        "status": "ok" if available_engines else "unavailable",
        "engines": available_engines,
    }

    chunk_count = len(clinical_vector_store.chunks)
    vector_ok = chunk_count > 0
    checks["vector_store"] = {
        "status": "ok" if vector_ok else "empty",
        "chunks_loaded": chunk_count,
    }

    redis_ok = True
    redis_url = getattr(settings, "REDIS_URL", None)
    if redis_url:
        try:
            import redis.asyncio as aioredis
            client = aioredis.from_url(redis_url, socket_connect_timeout=2.0, socket_timeout=2.0)
            try:
                await client.ping()
                checks["redis"] = {"status": "ok"}
            finally:
                await client.aclose()
        except Exception as exc:
            logger.warning("Readiness Redis check failed: %s", exc)
            redis_ok = False
            checks["redis"] = {"status": "error"}
    else:
        checks["redis"] = {"status": "not_configured"}

    ocr_required = getattr(settings, "ENVIRONMENT", "development") == "production"
    is_ready = db_ok and vector_ok and redis_ok and (bool(available_engines) if ocr_required else True)
    return JSONResponse(
        status_code=status.HTTP_200_OK if is_ready else status.HTTP_503_SERVICE_UNAVAILABLE,
        content={
            "status": "ready" if is_ready else "not_ready",
            "checks": checks,
        },
    )
