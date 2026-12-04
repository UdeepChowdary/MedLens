"""PostgreSQL Alembic migration & zero-drift schema verification suite.

Executed explicitly via `pytest -m postgres` when a PostgreSQL instance is
configured via `POSTGRES_TEST_URL` or `DATABASE_URL` (e.g. CI postgres:16 service).
"""

from __future__ import annotations

import asyncio
import os
from pathlib import Path
import uuid

from alembic import command
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
import pytest
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

import app.models  # noqa: F401 - ensure all ORM models register on Base.metadata
from app.core.config import settings
from app.database.seed import seed_database
from app.database.session import Base
from app.models.analysis import Analysis, ExtractedEntityModel


BACKEND_DIR = Path(__file__).resolve().parent.parent
ALEMBIC_INI = BACKEND_DIR / "alembic.ini"


def _resolve_postgres_urls() -> tuple[str, str]:
    """Returns (async_url, sync_url) for the configured PostgreSQL test database."""
    raw = os.getenv("POSTGRES_TEST_URL") or os.getenv("DATABASE_URL") or settings.DATABASE_URL
    if not raw.startswith("postgresql"):
        pytest.skip("PostgreSQL URL not configured (set POSTGRES_TEST_URL or postgresql DATABASE_URL).")

    if raw.startswith("postgresql+asyncpg://"):
        async_url = raw
        sync_url = raw.replace("postgresql+asyncpg://", "postgresql://", 1)
    elif raw.startswith("postgresql+psycopg"):
        async_url = "postgresql+asyncpg://" + raw.split("://", 1)[1]
        sync_url = raw
    else:
        async_url = raw.replace("postgresql://", "postgresql+asyncpg://", 1)
        sync_url = raw
    return async_url, sync_url


@pytest.mark.postgres
def test_alembic_upgrade_head_zero_drift_and_crud(monkeypatch: pytest.MonkeyPatch) -> None:
    """Runs Alembic upgrade head on PostgreSQL, checks zero ORM drift, seeds, and verifies CRUD."""
    async_url, _sync_url = _resolve_postgres_urls()
    monkeypatch.setattr(settings, "DATABASE_URL", async_url)

    cfg = Config(str(ALEMBIC_INI))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    cfg.set_main_option("sqlalchemy.url", async_url)

    # 1. Upgrade head and confirm idempotent re-run (runs outside an active event loop)
    command.upgrade(cfg, "head")
    command.upgrade(cfg, "head")

    script = ScriptDirectory.from_config(cfg)
    expected_heads = set(script.get_heads())

    # 2. Verify Alembic autogenerate detects zero un-migrated ORM changes
    command.check(cfg)

    async def _verify_schema_and_crud() -> None:
        pg_engine = create_async_engine(async_url, echo=False)
        try:
            async with pg_engine.connect() as conn:
                def _inspect_schema(sync_conn):
                    mig_ctx = MigrationContext.configure(sync_conn)
                    current_heads = set(mig_ctx.get_current_heads())
                    assert current_heads == expected_heads

                    inspector = inspect(sync_conn)
                    tables = set(inspector.get_table_names())
                    expected_tables = set(Base.metadata.tables.keys())
                    missing = expected_tables - tables
                    assert not missing, f"Missing tables after Alembic upgrade head: {sorted(missing)}"

                    prod_indexes = {idx["name"] for idx in inspector.get_indexes("products")}
                    assert "ix_products_brand_trgm" in prod_indexes

                await conn.run_sync(_inspect_schema)

            session_factory = async_sessionmaker(bind=pg_engine, class_=AsyncSession, expire_on_commit=False)
            async with session_factory() as session:
                await seed_database(session)
                await session.commit()

                analysis_id = str(uuid.uuid4())
                rec = Analysis(
                    id=analysis_id,
                    session_id="pg-migration-test-session",
                    status="verified",
                    image_sha256="a" * 64,
                    processing_time_ms=10,
                    confidence_aggregate=0.95,
                )
                rec.entities.append(
                    ExtractedEntityModel(
                        entity_type="INGREDIENT",
                        raw_text="Paracetamol 650 mg",
                        normalized_candidate="Paracetamol",
                        confidence=0.98,
                    )
                )
                session.add(rec)
                await session.commit()

                fetched = await session.get(Analysis, analysis_id)
                assert fetched is not None
                await session.delete(fetched)
                await session.commit()

                deleted_check = await session.execute(
                    text("SELECT count(*) FROM extracted_entities WHERE analysis_id = :aid"),
                    {"aid": analysis_id},
                )
                assert deleted_check.scalar_one() == 0

                # Verify UTC-aware ReferenceCache operations succeed on PostgreSQL TIMESTAMPTZ
                from app.services.references.base import ReferenceData
                from app.services.references.cache import ReferenceCache

                pg_cache = ReferenceCache(session=session)
                sample_ref = ReferenceData(
                    source_name="PubChem",
                    source_url="https://pubchem.ncbi.nlm.nih.gov/compound/1983",
                    source_id="CID-1983",
                    jurisdiction="GLOBAL",
                    canonical_name="Paracetamol",
                )
                await pg_cache.set("pubchem", "pg-tz-active", sample_ref, ttl_days=7)
                await pg_cache.set("pubchem", "pg-tz-expired", sample_ref, ttl_days=-1)
                purged = await pg_cache.cleanup_expired()
                assert purged >= 1
                assert await pg_cache.get("pubchem", "pg-tz-active") is not None
                assert await pg_cache.get("pubchem", "pg-tz-expired") is None
                assert await pg_cache.invalidate("pubchem", "pg-tz-active") is True
        finally:
            await pg_engine.dispose()

    asyncio.run(_verify_schema_and_crud())
