"""MedLens FastAPI Application Entry Point."""

from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, status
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
    """Initializes database schema and ensures baseline pharmaceutical seed catalog exists."""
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
    yield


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

    # 1. CORS Configuration
    if settings.CORS_ORIGINS:
        app.add_middleware(
            CORSMiddleware,
            allow_origin_regex=r".*",
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )

    # 2. Custom Application Performance & Audit Middleware (Kalvium: Backend Middleware)
    @app.middleware("http")
    async def request_performance_and_audit_middleware(request: Request, call_next):
        """Measures request duration, attaches audit headers, and logs execution timing."""
        import time
        start_time = time.perf_counter()
        response = await call_next(request)
        process_time_ms = (time.perf_counter() - start_time) * 1000.0
        response.headers["X-Process-Time-Ms"] = f"{process_time_ms:.2f}"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        return response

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

    # 3. Mount API v1 router
    app.include_router(api_router, prefix=settings.API_V1_STR)

    return app


app = create_application()
