"""MedLens FastAPI Application Entry Point."""

import asyncio
from datetime import datetime, timezone
from pathlib import Path
import re
import time
import uuid
from contextlib import asynccontextmanager
from typing import List, Optional, Tuple
from fastapi import FastAPI, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.core.errors import MedLensException, ErrorResponse
from app.core.logging import logger, request_id_ctx
from app.api.v1.api import api_router
from app.database.session import engine, Base, async_session_factory
import app.models  # Ensure all SQLAlchemy models are registered on Base.metadata


def _run_alembic_upgrade() -> None:
    """Runs Alembic migrations up to head using backend/alembic.ini."""
    from alembic import command
    from alembic.config import Config

    alembic_ini = Path(__file__).resolve().parents[1] / "alembic.ini"
    cfg = Config(str(alembic_ini))
    cfg.set_main_option("script_location", str(alembic_ini.parent / "migrations"))
    command.upgrade(cfg, "head")


async def _initialize_runtime_state() -> None:
    """Runs schema migrations/creation, catalog & RAG seeding, expired cleanup, and optional OCR warm-up."""
    try:
        is_memory_sqlite = ":memory:" in settings.DATABASE_URL
        if getattr(settings, "RUN_MIGRATIONS_ON_STARTUP", False) and not is_memory_sqlite:
            await asyncio.to_thread(_run_alembic_upgrade)
        else:
            async with engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)

        async with async_session_factory() as session:
            from app.database.seed import seed_database
            from app.repositories.analysis_repository import AnalysisRepository
            from app.services.rag.rag_service import ensure_vector_store_seeded
            from app.services.rag.vector_store import clinical_vector_store
            from app.models.reference import ExternalReferenceCache
            from sqlalchemy import delete as sql_delete

            await seed_database(session)
            await session.commit()

            ensure_vector_store_seeded()
            await clinical_vector_store.sync_from_db(session)

            # Purge expired anonymous default-session scans and expired external cache rows
            purged_scans = await AnalysisRepository(session).purge_expired_anonymous(
                ttl_days=getattr(settings, "ANONYMOUS_SCAN_TTL_DAYS", 7)
            )
            await session.execute(
                sql_delete(ExternalReferenceCache).where(
                    ExternalReferenceCache.expires_at < datetime.now(timezone.utc)
                )
            )
            await session.commit()
            if purged_scans:
                logger.info("Purged %d expired anonymous scan records.", purged_scans)
        if getattr(settings, "OCR_PREWARM", False):
            from app.services.ocr.dispatcher import OCRDispatcher
            warmed = await asyncio.to_thread(OCRDispatcher().prewarm)
            logger.info("OCR prewarm completed for engines: %s", warmed)
        logger.info("Database schemas, seed monographs, and RAG vector store verified.")
    except asyncio.CancelledError:
        raise
    except Exception as exc:
        logger.warning(f"Database auto-initialization warning: {exc}")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initializes database schema, seeds catalog, syncs RAG store, and disposes engines on shutdown."""
    startup_task: Optional[asyncio.Task] = None
    if getattr(settings, "DEFER_STARTUP_INIT", False):
        startup_task = asyncio.create_task(_initialize_runtime_state())
    else:
        await _initialize_runtime_state()
    app.state.startup_task = startup_task
    try:
        yield
    finally:
        if startup_task is not None and not startup_task.done():
            startup_task.cancel()
            try:
                await startup_task
            except asyncio.CancelledError:
                pass
        app.state.startup_task = None
        try:
            await engine.dispose()
        except Exception:
            pass
        try:
            from app.database.mongodb import mongo_feedback_repo
            mongo_feedback_repo.close()
        except Exception:
            pass


def _build_cors_config(cors_origins: List[str]) -> Tuple[List[str], Optional[str]]:
    """Splits CORS_ORIGINS into exact origins and a safe anchored subdomain regex."""
    exact_origins: List[str] = []
    wildcard_patterns: List[str] = []

    for raw_origin in cors_origins:
        origin = raw_origin.strip().rstrip("/")
        if not origin or origin == "*":
            continue

        if "*" not in origin:
            exact_origins.append(origin)
            continue

        if "://" not in origin:
            continue

        scheme, host_part = origin.split("://", 1)
        if scheme not in {"http", "https"}:
            continue
        if any(ch in host_part for ch in ("/", "?", "#", "@")):
            continue

        if host_part.startswith("*."):
            suffix = host_part[2:]
            if suffix and "*" not in suffix and "." in suffix:
                wildcard_patterns.append(
                    f"{re.escape(scheme)}://(?:[a-zA-Z0-9-]+\\.)+{re.escape(suffix)}"
                )

    allow_origin_regex = (
        f"^(?:{'|'.join(wildcard_patterns)})$" if wildcard_patterns else None
    )
    return exact_origins, allow_origin_regex


def _internal_error_response() -> JSONResponse:
    """Builds a sanitized HTTP 500 JSONResponse without leaking internal exception details."""
    error_payload = ErrorResponse(
        error_code="ERR_INTERNAL_SERVER_ERROR",
        message="An unexpected internal error occurred.",
    )
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content=error_payload.model_dump(),
    )


def _attach_security_headers(response: Response, process_time_ms: float, path: str = "") -> None:
    """Attaches timing, audit, and HTTP security headers to an outgoing response."""
    response.headers["X-Process-Time-Ms"] = f"{process_time_ms:.2f}"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(self), microphone=()"
    response.headers["X-XSS-Protection"] = "0"
    if not path.startswith(("/docs", "/redoc")):
        response.headers.setdefault("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
    if path.startswith(("/api/v1/analyses", "/api/v1/feedback", "/api/v1/personalize")):
        response.headers.setdefault("Cache-Control", "no-store")
    if getattr(settings, "ENVIRONMENT", "development").lower() in {"production", "prod"}:
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"


def create_application() -> FastAPI:
    """Factory creating and configuring the primary FastAPI instance."""
    is_prod = getattr(settings, "ENVIRONMENT", "development").lower() in {"production", "prod"}
    app = FastAPI(
        title=settings.PROJECT_NAME,
        description=(
            "MedLens verification-first medicine composition analysis engine. "
            "Deterministic extraction, normalization, and comparison."
        ),
        version="0.1.0",
        openapi_url=None if is_prod else f"{settings.API_V1_STR}/openapi.json",
        docs_url=None if is_prod else "/docs",
        redoc_url=None if is_prod else "/redoc",
        lifespan=lifespan,
    )

    # 1. Custom Application Performance & Audit Middleware (registered before CORS so CORS is outermost)
    @app.middleware("http")
    async def request_performance_and_audit_middleware(request: Request, call_next):
        """Measures request duration, tracks X-Request-ID, attaches security headers, and sanitizes 500s."""
        raw_req_id = (request.headers.get("X-Request-ID") or "").strip()
        req_id = raw_req_id if re.match(r"^[a-zA-Z0-9_\-\.]{6,64}$", raw_req_id) else str(uuid.uuid4())
        ctx_token = request_id_ctx.set(req_id)
        start_time = time.perf_counter()
        try:
            startup_task = getattr(app.state, "startup_task", None)
            health_prefix = f"{settings.API_V1_STR}/health"
            if (
                startup_task is not None
                and not startup_task.done()
                and not request.url.path.startswith(health_prefix)
            ):
                try:
                    await asyncio.shield(startup_task)
                except Exception:
                    pass
            try:
                response = await call_next(request)
            except Exception:
                logger.exception("Unhandled exception on %s %s", request.method, request.url.path)
                response = _internal_error_response()
            process_time_ms = (time.perf_counter() - start_time) * 1000.0
            response.headers["X-Request-ID"] = req_id
            _attach_security_headers(response, process_time_ms, path=request.url.path)
            rate_limit_headers = getattr(request.state, "rate_limit_headers", None)
            if rate_limit_headers:
                for header_name, header_val in rate_limit_headers.items():
                    response.headers.setdefault(header_name, header_val)
            logger.info(
                "http_request method=%s path=%s status=%s duration_ms=%.2f",
                request.method,
                request.url.path,
                response.status_code,
                process_time_ms,
            )
            return response
        finally:
            request_id_ctx.reset(ctx_token)

    # 2. CORS Configuration (registered after HTTP middleware so it wraps all responses including 500s)
    if settings.CORS_ORIGINS:
        exact_origins, allow_origin_regex = _build_cors_config(list(settings.CORS_ORIGINS))
        if exact_origins or allow_origin_regex:
            app.add_middleware(
                CORSMiddleware,
                allow_origins=exact_origins,
                allow_origin_regex=allow_origin_regex,
                allow_credentials=True,
                allow_methods=["*"],
                allow_headers=["*"],
            )

    # 3. Custom Exception Handlers
    @app.exception_handler(MedLensException)
    async def medlens_exception_handler(request: Request, exc: MedLensException) -> JSONResponse:
        logger.warning(f"Domain error [{exc.error_code}]: {exc.message}")
        error_payload = ErrorResponse(
            error_code=exc.error_code,
            message=exc.message,
            details=exc.details,
        )
        return JSONResponse(
            status_code=exc.status_code,
            content=error_payload.model_dump(),
            headers=exc.headers or None,
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
        logger.warning(f"Request validation error on {request.url.path}: {exc.errors()}")
        error_payload = ErrorResponse(
            error_code="ERR_REQUEST_VALIDATION_FAILED",
            message="Request body or query parameters failed schema validation.",
            details={"errors": exc.errors()},
        )
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content=error_payload.model_dump(),
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled exception on %s %s", request.method, request.url.path)
        return _internal_error_response()

    # 3. Mount API v1 router
    app.include_router(api_router, prefix=settings.API_V1_STR)

    try:
        from app.core.logging import init_sentry
        init_sentry()
    except Exception as exc:
        logger.debug("Optional Sentry initialization skipped: %s", exc)

    return app


app = create_application()
