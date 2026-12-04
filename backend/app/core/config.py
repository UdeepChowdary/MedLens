"""Application settings and environment configuration."""

from typing import List, Optional, Union
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    PROJECT_NAME: str = "MedLens Verification Engine"
    API_V1_STR: str = "/api/v1"
    ENVIRONMENT: str = "development"
    LOG_FORMAT: str = "text"
    CORS_ORIGINS: Union[List[str], str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "https://med-lens-drab.vercel.app",
    ]
    MAX_UPLOAD_SIZE_MB: int = 15
    DATABASE_URL: str = "sqlite+aiosqlite:///./medlens.db"
    MONGODB_URL: str = "mongodb://localhost:27017"
    MONGODB_DB_NAME: str = "medlens_nosql"
    FEEDBACK_STORAGE_BACKEND: str = "auto"
    REDIS_URL: Optional[str] = None
    RUN_MIGRATIONS_ON_STARTUP: bool = False
    DEFER_STARTUP_INIT: bool = False
    ANONYMOUS_SCAN_TTL_DAYS: int = 7
    FIREBASE_PROJECT_ID: str = "medlens-8e318"
    ALLOW_DEFAULT_SESSION_FALLBACK: bool = True
    OCR_ENABLE_PADDLE: Optional[bool] = None
    OCR_PREWARM: bool = False
    SENTRY_DSN: Optional[str] = None
    RATE_LIMIT_ENABLED: bool = True
    RATE_LIMIT_ANALYSES_PER_MINUTE: int = 20
    RATE_LIMIT_AI_PER_MINUTE: int = 30
    RATE_LIMIT_FEEDBACK_PER_MINUTE: int = 30
    RATE_LIMIT_READ_PER_MINUTE: int = 60

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v: Union[str, List[str]]) -> List[str]:
        if isinstance(v, str) and not v.startswith("["):
            return [i.strip() for i in v.split(",")]
        elif isinstance(v, (list, str)):
            return v  # let pydantic parse json list string if applicable
        raise ValueError(v)

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )


settings = Settings()
