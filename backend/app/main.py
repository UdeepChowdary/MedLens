"""MedLens FastAPI Application Entry Point."""

import re
import time
from contextlib import asynccontextmanager
from typing import List, Optional, Tuple
from fastapi import FastAPI, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.core.errors import MedLensException, ErrorResponse
from app.core.logging import logger
from app.api.v1.api import api_router
from app.database.session import engine, Base, async_session_factory
import app.models  # Ensure all SQLAlchemy models are registered on Base.metadata


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initializes database schema, seeds catalog, and disposes engines cleanly on shutdown."""
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        async with async_session_factory() as session:
            from app.database.seed import seed_database
            await seed_database(session)
            await session.commit()
        logger.info("Database schemas and seed monographs successfully verified.")
    except Exception as exc:
        logger.warning(f"Database auto-initialization warning: {exc}")
    try:
        yield
    finally:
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


def _attach_security_headers(response: Response, process_time_ms: float) -> None:
    """Attaches timing, audit, and HTTP security headers to an outgoing response."""
    response.headers["X-Process-Time-Ms"] = f"{process_time_ms:.2f}"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(self), microphone=()"
    response.headers["X-XSS-Protection"] = "0"
    if getattr(settings, "ENVIRONMENT", "development").lower() == "production":
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"


def create_application() -> FastAPI:
    """Factory creating and configuring the primary FastAPI instance."""
    app = FastAPI(
        title=settings.PROJECT_NAME,
        description=(
            "MedLens verification-first medicine composition analysis engine. "
            "Deterministic extraction, normalization, and comparison."
        ),
        version="0.1.0",
        openapi_url=f"{settings.API_V1_STR}/openapi.json",
        docs_url="/docs",
        redoc_url="/redoc",
        lifespan=lifespan,
    )

    # 1. Custom Application Performance & Audit Middleware (registered before CORS so CORS is outermost)
    @app.middleware("http")
    async def request_performance_and_audit_middleware(request: Request, call_next):
        """Measures request duration, attaches audit & security headers, and sanitizes unexpected 500s."""
        start_time = time.perf_counter()
        try:
            response = await call_next(request)
        except Exception:
            logger.exception("Unhandled exception on %s %s", request.method, request.url.path)
            response = _internal_error_response()
        process_time_ms = (time.perf_counter() - start_time) * 1000.0
        _attach_security_headers(response, process_time_ms)
        rate_limit_headers = getattr(request.state, "rate_limit_headers", None)
        if rate_limit_headers:
            for header_name, header_val in rate_limit_headers.items():
                response.headers.setdefault(header_name, header_val)
        return response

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

    return app


app = create_application()
