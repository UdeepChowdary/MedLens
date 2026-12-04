"""Offline bulk CSV medicine catalog importer for MedLens.

Bulk-upserts commercial brand-to-salt formulations into PostgreSQL/SQLite
with `is_curated=False` so large catalogs (10k-250k+ products) stay indexed
in the database without increasing FastAPI container RAM or startup time.

Example:
    python scripts/import_catalog.py --csv data/indian_medicines.csv --dry-run
    DATABASE_URL="postgresql+asyncpg://..." python scripts/import_catalog.py --csv catalog.csv
"""

from __future__ import annotations

import argparse
import asyncio
import csv
from dataclasses import dataclass
import os
from pathlib import Path
import re
import sys
from typing import Dict, List, Optional, Tuple
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

# Allow running directly as `python scripts/import_catalog.py` from `backend/`
BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

import app.models  # noqa: F401 - register all SQLAlchemy models
from app.core.config import settings
from app.database.session import Base
from app.models.product import Ingredient, IngredientAlias, Product, ProductIngredient

_SALT_COMP_RE = re.compile(
    r"^\s*([A-Za-z][A-Za-z0-9\s\-\.\,\/]+?)\s*(?:\(\s*([\d]+(?:\.\d+)?)\s*(mg|mcg|ug|g|ml|iu|%)\s*\)|([\d]+(?:\.\d+)?)\s*(mg|mcg|ug|g|ml|iu|%))?\s*$",
    re.IGNORECASE,
)
_IP_SUFFIX_RE = re.compile(r"\b(?:IP|BP|USP)\b", re.IGNORECASE)


@dataclass
class ParsedSalt:
    """Single parsed salt + optional strength extracted from a composition column."""

    salt_name: str
    strength_numeric: Optional[float]
    strength_unit: str
    raw_label: str


@dataclass
class ImportSummary:
    """Structured counters returned by bulk CSV catalog import."""

    total_rows: int = 0
    products_inserted: int = 0
    products_skipped_existing: int = 0
    products_skipped_invalid: int = 0
    salts_linked: int = 0
    salts_created: int = 0


def parse_compositions(raw_composition: str) -> List[ParsedSalt]:
    """Splits a '+' or '/' delimited composition string into normalized salt parts."""
    if not raw_composition or not raw_composition.strip():
        return []

    parts = [p.strip() for p in re.split(r"\s*\+\s*", raw_composition.strip()) if p.strip()]
    parsed: List[ParsedSalt] = []
    for part in parts:
        cleaned = _IP_SUFFIX_RE.sub("", part).strip()
        m = _SALT_COMP_RE.match(cleaned)
        if not m:
            continue
        salt_name = re.sub(r"\s+", " ", m.group(1)).strip(" -/,.")
        if len(salt_name) < 2:
            continue
        num_str = m.group(2) or m.group(4)
        unit_str = (m.group(3) or m.group(5) or "unspecified").lower()
        if unit_str == "ug":
            unit_str = "mcg"
        strength_val = float(num_str) if num_str else None
        parsed.append(
            ParsedSalt(
                salt_name=salt_name,
                strength_numeric=strength_val,
                strength_unit=unit_str,
                raw_label=part[:255],
            )
        )
    return parsed


def _normalize_lookup_key(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s]", " ", text.lower())).strip()


async def import_csv_to_session(
    session: AsyncSession,
    csv_path: Path,
    *,
    brand_col: str = "brand_name",
    composition_col: str = "composition",
    manufacturer_col: str = "manufacturer",
    form_col: str = "dosage_form",
    country_code: str = "IN",
    batch_size: int = 1000,
    limit: Optional[int] = None,
    create_missing_salts: bool = True,
    dry_run: bool = False,
) -> ImportSummary:
    """Reads a CSV catalog and batch-inserts new products and ingredient links."""
    summary = ImportSummary()

    # Load compact salt lookup & existing (brand, form) keys once
    ing_by_key: Dict[str, str] = {}
    for ing_id, pref_name in (await session.execute(select(Ingredient.id, Ingredient.preferred_name))).all():
        ing_by_key[_normalize_lookup_key(pref_name)] = ing_id

    for ing_id, alias_text, norm_alias in (
        await session.execute(
            select(IngredientAlias.ingredient_id, IngredientAlias.alias_text, IngredientAlias.normalized_alias)
        )
    ).all():
        if norm_alias:
            ing_by_key.setdefault(_normalize_lookup_key(norm_alias), ing_id)
        if alias_text:
            ing_by_key.setdefault(_normalize_lookup_key(alias_text), ing_id)

    existing_products = {
        (b.strip().lower(), (f or "tablet").strip().lower())
        for b, f in (await session.execute(select(Product.brand_name, Product.dosage_form))).all()
        if b
    }

    pending_count = 0
    with csv_path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            if limit is not None and summary.total_rows >= limit:
                break
            summary.total_rows += 1

            brand_name = (row.get(brand_col) or "").strip()
            raw_comp = (row.get(composition_col) or "").strip()
            dosage_form = (row.get(form_col) or "Tablet").strip() or "Tablet"
            manufacturer = (row.get(manufacturer_col) or "").strip() or None

            if not brand_name or not raw_comp:
                summary.products_skipped_invalid += 1
                continue

            salts = parse_compositions(raw_comp)
            if not salts:
                summary.products_skipped_invalid += 1
                continue

            dedupe_key = (brand_name.lower(), dosage_form.lower())
            if dedupe_key in existing_products:
                summary.products_skipped_existing += 1
                continue

            existing_products.add(dedupe_key)
            product_id = str(uuid.uuid4())
            summary.products_inserted += 1

            seen_ing_ids = set()
            comp_rows: List[ProductIngredient] = []
            for salt in salts:
                salt_key = _normalize_lookup_key(salt.salt_name)
                ing_id = ing_by_key.get(salt_key)
                if ing_id is None:
                    if not create_missing_salts:
                        continue
                    ing_id = str(uuid.uuid4())
                    ing_by_key[salt_key] = ing_id
                    summary.salts_created += 1
                    if not dry_run:
                        session.add(
                            Ingredient(
                                id=ing_id,
                                preferred_name=salt.salt_name.title()[:255],
                                drug_class="External Catalog Salt",
                            )
                        )

                if ing_id in seen_ing_ids:
                    continue
                seen_ing_ids.add(ing_id)
                summary.salts_linked += 1
                comp_rows.append(
                    ProductIngredient(
                        id=str(uuid.uuid4()),
                        product_id=product_id,
                        ingredient_id=ing_id,
                        raw_label_text=salt.raw_label,
                        strength_numeric=salt.strength_numeric,
                        strength_unit=salt.strength_unit,
                        is_active=True,
                    )
                )

            if not comp_rows:
                summary.products_inserted -= 1
                summary.products_skipped_invalid += 1
                continue

            if not dry_run:
                session.add(
                    Product(
                        id=product_id,
                        brand_name=brand_name[:255],
                        manufacturer=manufacturer[:255] if manufacturer else None,
                        dosage_form=dosage_form[:100],
                        country_code=country_code[:10],
                        status="approved",
                        is_curated=False,
                    )
                )
                for c_row in comp_rows:
                    session.add(c_row)

                pending_count += 1
                if pending_count >= batch_size:
                    await session.commit()
                    pending_count = 0

    if not dry_run and pending_count > 0:
        await session.commit()

    return summary


async def _run_cli(args: argparse.Namespace) -> ImportSummary:
    db_url = args.database_url or os.environ.get("DATABASE_URL") or settings.DATABASE_URL
    if db_url.startswith("postgres://"):
        db_url = db_url.replace("postgres://", "postgresql+asyncpg://", 1)
    elif db_url.startswith("postgresql://") and "+asyncpg" not in db_url:
        db_url = db_url.replace("postgresql://", "postgresql+asyncpg://", 1)

    engine = create_async_engine(db_url, echo=False)
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        session_factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
        async with session_factory() as session:
            return await import_csv_to_session(
                session,
                Path(args.csv),
                brand_col=args.brand_col,
                composition_col=args.composition_col,
                manufacturer_col=args.manufacturer_col,
                form_col=args.form_col,
                country_code=args.country_code,
                batch_size=args.batch_size,
                limit=args.limit,
                create_missing_salts=args.create_missing_salts,
                dry_run=args.dry_run,
            )
    finally:
        await engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(description="Bulk import medicine brand-to-salt CSV into MedLens.")
    parser.add_argument("--csv", required=True, help="Path to CSV catalog file")
    parser.add_argument("--database-url", default=None, help="Override DATABASE_URL")
    parser.add_argument("--brand-col", default="brand_name")
    parser.add_argument("--composition-col", default="composition")
    parser.add_argument("--manufacturer-col", default="manufacturer")
    parser.add_argument("--form-col", default="dosage_form")
    parser.add_argument("--country-code", default="IN")
    parser.add_argument("--batch-size", type=int, default=1000)
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument(
        "--create-missing-salts",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="Create canonical Ingredient rows for salts not yet in catalog",
    )
    parser.add_argument("--dry-run", action="store_true", help="Parse and count rows without writing to DB")
    args = parser.parse_args()

    summary = asyncio.run(_run_cli(args))
    print(
        f"Catalog import {'(DRY RUN) ' if args.dry_run else ''}complete: "
        f"rows={summary.total_rows}, inserted={summary.products_inserted}, "
        f"skipped_existing={summary.products_skipped_existing}, skipped_invalid={summary.products_skipped_invalid}, "
        f"salts_linked={summary.salts_linked}, salts_created={summary.salts_created}"
    )


if __name__ == "__main__":
    main()
