"""Tests for scalable brand catalog indexing, RAG bounds, and CSV bulk importer."""

import csv
import uuid
from pathlib import Path

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.product import Ingredient, Product, ProductIngredient
from app.services.clinical_agent_service import ClinicalAgentService
from app.services.rag.vector_store import ClinicalVectorStore
from scripts.import_catalog import import_csv_to_session, parse_compositions


def test_parse_compositions_handles_single_and_combo_salts() -> None:
    single = parse_compositions("Paracetamol IP (650mg)")
    assert len(single) == 1
    assert single[0].salt_name == "Paracetamol"
    assert single[0].strength_numeric == 650.0
    assert single[0].strength_unit == "mg"

    combo = parse_compositions("Aceclofenac 100mg + Paracetamol (325mg)")
    assert [c.salt_name for c in combo] == ["Aceclofenac", "Paracetamol"]
    assert [c.strength_numeric for c in combo] == [100.0, 325.0]


@pytest.mark.asyncio
async def test_vector_store_skips_bulk_non_curated_products(db_session: AsyncSession) -> None:
    bulk_prod_id = str(uuid.uuid4())
    ing = (
        await db_session.execute(select(Ingredient).where(Ingredient.preferred_name == "Paracetamol"))
    ).scalar_one()

    bulk_prod = Product(
        id=bulk_prod_id,
        brand_name="BulkScaleBrand 650",
        manufacturer="Generic Lab",
        dosage_form="Tablet",
        country_code="IN",
        status="approved",
        is_curated=False,
    )
    db_session.add(bulk_prod)
    db_session.add(
        ProductIngredient(
            id=str(uuid.uuid4()),
            product_id=bulk_prod_id,
            ingredient_id=ing.id,
            raw_label_text="Paracetamol 650 mg",
            strength_numeric=650.0,
            strength_unit="mg",
            is_active=True,
        )
    )
    await db_session.commit()

    store = ClinicalVectorStore()
    await store.sync_from_db(db_session)

    chunk_ids = {c.chunk_id for c in store.chunks}
    assert f"db-prod-{bulk_prod_id}" not in chunk_ids
    assert f"db-ing-{ing.id}" in chunk_ids

    # ClinicalAgentService still resolves the bulk DB product on demand via indexed lookup
    agent = ClinicalAgentService(db_session)
    found = await agent._extract_db_drug_candidates("Can I take BulkScaleBrand 650 for fever?")
    assert "BulkScaleBrand 650" in found

    # Cleanup test record
    await db_session.delete(bulk_prod)
    await db_session.commit()


@pytest.mark.asyncio
async def test_import_csv_to_session_dry_run_and_upsert(tmp_path: Path, db_session: AsyncSession) -> None:
    csv_file = tmp_path / "sample_catalog.csv"
    with csv_file.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(
            handle,
            fieldnames=["brand_name", "composition", "manufacturer", "dosage_form"],
        )
        writer.writeheader()
        writer.writerow(
            {
                "brand_name": "JanAushadhi Para 650",
                "composition": "Acetaminophen (650mg)",
                "manufacturer": "BPPI",
                "dosage_form": "Tablet",
            }
        )
        writer.writerow(
            {
                "brand_name": "Meftal-Spas Test",
                "composition": "Mefenamic Acid 250mg + Dicyclomine 10mg",
                "manufacturer": "Blue Cross",
                "dosage_form": "Tablet",
            }
        )
        # Duplicate existing curated brand should be skipped cleanly
        writer.writerow(
            {
                "brand_name": "Dolo 650",
                "composition": "Paracetamol 650mg",
                "manufacturer": "Micro Labs Ltd",
                "dosage_form": "Tablet",
            }
        )

    dry = await import_csv_to_session(db_session, csv_file, dry_run=True)
    assert dry.total_rows == 3
    assert dry.products_inserted == 2
    assert dry.products_skipped_existing == 1
    assert dry.salts_linked == 3

    applied = await import_csv_to_session(db_session, csv_file, dry_run=False)
    assert applied.products_inserted == 2
    assert applied.products_skipped_existing == 1

    imported_prod = (
        await db_session.execute(select(Product).where(Product.brand_name == "JanAushadhi Para 650"))
    ).scalar_one_or_none()
    assert imported_prod is not None
    assert imported_prod.is_curated is False

    # Cleanup inserted rows so session remains clean for sibling tests
    await db_session.delete(imported_prod)
    meftal = (
        await db_session.execute(select(Product).where(Product.brand_name == "Meftal-Spas Test"))
    ).scalar_one_or_none()
    if meftal is not None:
        await db_session.delete(meftal)
    await db_session.commit()
