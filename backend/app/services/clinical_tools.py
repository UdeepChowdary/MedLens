"""MedLens Clinical AI Tools for Gemini Function Calling (Kalvium: Week 3 Tool Use).

Provides executable clinical database query functions:
1. search_medicine_database: Queries brand formulations and chemical composition.
2. check_drug_interaction: Detects clinical interactions and duplicate therapy risks.
3. get_monograph_safety: Retrieves contraindications, boxed warnings, and precautions.
"""

from typing import Dict, Any, List, Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.product import Product, ProductIngredient, Ingredient
from app.models.clinical import DrugInteraction, ClinicalInformation
from app.repositories.product_repository import ProductRepository
from app.repositories.ingredient_repository import IngredientRepository
from app.repositories.interaction_repository import InteractionRepository
from app.services.references.cache import ReferenceCache
from app.services.references.coordinator import ReferenceCoordinator


async def search_medicine_database(session: AsyncSession, query: str) -> Dict[str, Any]:
    """Search the MedLens pharmaceutical database for a medicine brand or generic salt name.

    Args:
        session: Active SQLAlchemy database session.
        query: Medicine brand name (e.g. 'Dolo 650', 'Combiflam', 'Pan 40', 'Zerodol-SP')
               or generic chemical salt (e.g. 'Paracetamol', 'Ibuprofen', 'Pantoprazole').

    Returns:
        Structured record containing brand name, manufacturer, dosage form, and active ingredients.
    """
    clean_query = query.strip()
    prod_repo = ProductRepository(session)
    ing_repo = IngredientRepository(session)

    # 1. Search products by brand name
    products = await prod_repo.search(clean_query, limit=3)
    if products:
        p = products[0]
        actives = []
        for comp in p.compositions:
            strength_desc = f"{comp.strength_numeric} {comp.strength_unit}".strip() if comp.strength_numeric else comp.raw_label_text
            actives.append({
                "canonical_name": comp.ingredient.preferred_name if comp.ingredient else "Active Substance",
                "strength": strength_desc,
                "role": "active" if comp.is_active else "inactive",
            })
        return {
            "found": True,
            "entity_type": "product",
            "brand_name": p.brand_name,
            "manufacturer": p.manufacturer or "Unknown Manufacturer",
            "dosage_form": p.dosage_form or "Tablet",
            "active_ingredients": actives,
            "matched_by": f"Found catalog product '{p.brand_name}'",
        }

    # 2. Search canonical ingredients
    ingredient = await ing_repo.find_canonical_by_alias(clean_query)
    if not ingredient:
        ingredients = await ing_repo.search(clean_query, limit=1)
        if ingredients:
            ingredient = ingredients[0]

    if ingredient:
        return {
            "found": True,
            "entity_type": "ingredient",
            "canonical_name": ingredient.preferred_name,
            "cas_number": ingredient.cas_number or "N/A",
            "pubchem_cid": ingredient.pubchem_cid or "N/A",
            "description": ingredient.description or "Active therapeutic pharmaceutical substance.",
            "matched_by": f"Found canonical ingredient '{ingredient.preferred_name}'",
        }

    return {
        "found": False,
        "query": clean_query,
        "message": f"No pharmaceutical monograph or product found matching '{clean_query}'.",
    }


async def check_drug_interaction(session: AsyncSession, drug_a: str, drug_b: str) -> Dict[str, Any]:
    """Check clinical drug-drug interactions and duplicate therapy risks between two medicines or active salts.

    Args:
        session: Active SQLAlchemy database session.
        drug_a: First medicine brand or active salt (e.g. 'Dolo 650' or 'Paracetamol').
        drug_b: Second medicine brand or active salt (e.g. 'Combiflam' or 'Ibuprofen').

    Returns:
        Detailed clinical interaction warning, severity level, and pharmacological explanation.
    """
    prod_repo = ProductRepository(session)
    ing_repo = IngredientRepository(session)

    async def resolve_to_salts(drug_name: str) -> List[Ingredient]:
        salts = []
        clean_name = drug_name.strip()
        # 1. Exact brand-name match first
        p = await prod_repo.get_by_brand_name(clean_name)
        if p:
            for c in p.compositions:
                if c.ingredient:
                    salts.append(c.ingredient)
            return salts

        # 2. Exact canonical ingredient / alias before fuzzy product search
        #    (prevents "Paracetamol" from resolving to a multi-salt combo product like Combiflam)
        ing = await ing_repo.find_canonical_by_alias(clean_name)
        if ing:
            salts.append(ing)
            return salts

        # 3. Partial product brand search
        prods = await prod_repo.search(clean_name, limit=1)
        if prods:
            for c in prods[0].compositions:
                if c.ingredient:
                    salts.append(c.ingredient)
            return salts

        # 4. Partial ingredient fallback
        ings = await ing_repo.search(clean_name, limit=1)
        if ings:
            salts.append(ings[0])
        return salts

    salts_a = await resolve_to_salts(drug_a)
    salts_b = await resolve_to_salts(drug_b)

    names_a = [s.preferred_name.lower() for s in salts_a]
    names_b = [s.preferred_name.lower() for s in salts_b]

    # Check for Duplicate Active Ingredient Therapy (e.g. Dolo 650 + Combiflam both have Paracetamol)
    overlap = sorted(set(names_a).intersection(set(names_b)))
    if overlap:
        shared_name = overlap[0].title()
        extra_note = (
            " For Paracetamol/Acetaminophen, exceeding 4,000 mg/day can cause acute hepatotoxicity (fatal liver injury)."
            if any(k in shared_name.lower() for k in ("paracetamol", "acetaminophen"))
            else f" Cumulative dosing of {shared_name} increases toxicity and dose-dependent adverse effects."
        )
        return {
            "interaction_found": True,
            "severity": "HIGH",
            "risk_type": "DUPLICATE_THERAPY",
            "drugs_evaluated": [drug_a, drug_b],
            "shared_ingredient": shared_name,
            "clinical_warning": (
                f"DUPLICATE THERAPY HAZARD: Both '{drug_a}' and '{drug_b}' contain {shared_name}. "
                f"Taking both concurrently creates a severe overdose risk.{extra_note} "
                f"Do not combine without direct medical supervision."
            ),
        }

    # Query pairwise documented drug interactions ONLY across drug A <-> drug B (avoid intra-product FDC leaks)
    if salts_a and salts_b:
        interaction_repo = InteractionRepository(session)
        ids_a = {s.id for s in salts_a}
        ids_b = {s.id for s in salts_b}
        all_ids = list(ids_a | ids_b)
        documented = await interaction_repo.find_interactions_for_ingredients(all_ids)
        cross_interactions = [
            inter
            for inter in documented
            if (inter.ingredient_a_id in ids_a and inter.ingredient_b_id in ids_b)
            or (inter.ingredient_a_id in ids_b and inter.ingredient_b_id in ids_a)
        ]
        if cross_interactions:
            severity_rank = {"contraindicated": 4, "major": 3, "high": 3, "moderate": 2, "minor": 1}
            cross_interactions.sort(
                key=lambda item: severity_rank.get((item.severity or "").lower(), 0),
                reverse=True,
            )
            primary_int = cross_interactions[0]
            combined_effects = " | ".join(
                dict.fromkeys(inter.clinical_effect for inter in cross_interactions if inter.clinical_effect)
            )
            return {
                "interaction_found": True,
                "severity": primary_int.severity.upper(),
                "risk_type": "PHARMACOKINETIC_INTERACTION",
                "drugs_evaluated": [drug_a, drug_b],
                "clinical_warning": combined_effects or primary_int.clinical_effect,
                "source": primary_int.source.source_name if primary_int.source else "Clinical Pharmacopeia Monograph",
            }

    # Common clinical rule check (Aspirin + NSAID / Ibuprofen)
    all_names = names_a + names_b
    if any("aspirin" in n or "acetylsalicylic" in n for n in all_names) and any("ibuprofen" in n or "aceclofenac" in n for n in all_names):
        return {
            "interaction_found": True,
            "severity": "HIGH",
            "risk_type": "NSAID_BLEEDING_RISK",
            "drugs_evaluated": [drug_a, drug_b],
            "clinical_warning": (
                "MAJOR INTERACTION: Concurrent use of Aspirin with another NSAID significantly increases the risk of "
                "gastrointestinal ulceration and hemorrhage. NSAIDs also attenuate the irreversible antiplatelet "
                "cardioprotective benefit of low-dose Aspirin."
            ),
        }

    return {
        "interaction_found": False,
        "severity": "NONE",
        "drugs_evaluated": [drug_a, drug_b],
        "clinical_warning": f"No major documented clinical contraindication or duplicate therapy identified between '{drug_a}' and '{drug_b}'. Always follow prescribed dosages.",
    }


async def get_monograph_safety(session: AsyncSession, drug_or_salt: str) -> Dict[str, Any]:
    """Retrieve verified clinical indications, contraindications, and boxed warnings.

    Args:
        session: Active SQLAlchemy database session.
        drug_or_salt: Medicine brand name or active ingredient name.

    Returns:
        Curated safety profile and medical contraindications.
    """
    prod_repo = ProductRepository(session)
    ing_repo = IngredientRepository(session)

    # Resolve entity ID
    subject_id = None
    subject_type = "ingredient"
    target_name = drug_or_salt

    p = await prod_repo.get_by_brand_name(drug_or_salt)
    if p:
        subject_id = p.id
        subject_type = "product"
        target_name = p.brand_name
    else:
        ing = await ing_repo.find_canonical_by_alias(drug_or_salt)
        if ing:
            subject_id = ing.id
            subject_type = "ingredient"
            target_name = ing.preferred_name

    precautions = []
    contraindications = []
    adverse_effects = []

    ingredient_ids: List[str] = []
    if p and p.compositions:
        ingredient_ids = [c.ingredient_id for c in p.compositions if c.ingredient_id]

    if subject_id:
        stmt = select(ClinicalInformation).where(
            (ClinicalInformation.subject_id == subject_id) &
            (ClinicalInformation.subject_type == subject_type)
        )
        res = await session.execute(stmt)
        for claim in res.scalars().all():
            if claim.category == "precaution":
                precautions.append(claim.claim_text)
            elif claim.category == "contraindication":
                contraindications.append(claim.claim_text)
            elif claim.category == "adverse_effect":
                adverse_effects.append(claim.claim_text)

    if ingredient_ids and (not precautions or not contraindications):
        ing_stmt = select(ClinicalInformation).where(
            (ClinicalInformation.subject_id.in_(ingredient_ids)) &
            (ClinicalInformation.subject_type == "ingredient")
        )
        ing_res = await session.execute(ing_stmt)
        for claim in ing_res.scalars().all():
            if claim.category == "precaution" and claim.claim_text not in precautions:
                precautions.append(claim.claim_text)
            elif claim.category == "contraindication" and claim.claim_text not in contraindications:
                contraindications.append(claim.claim_text)
            elif claim.category == "adverse_effect" and claim.claim_text not in adverse_effects:
                adverse_effects.append(claim.claim_text)

    # Fallback to ReferenceCoordinator (openFDA / PubChem / ReferenceCache) when local DB lacks claims
    source_provenance: List[str] = ["MedLens Local Monograph Database"] if (precautions or contraindications) else []
    if not precautions and not contraindications:
        try:
            coordinator = ReferenceCoordinator(cache=ReferenceCache(session=session))
            lookups = await coordinator.lookup_ingredient(target_name)
            verified_lookups = {
                k: v for k, v in lookups.items()
                if v and not (getattr(v, "raw_payload", None) or {}).get("inferred")
            }
            if verified_lookups:
                profile = coordinator.consolidate_clinical_profile(verified_lookups)
                sources = coordinator.build_evidence_sources(verified_lookups)
                precautions = profile.get("warnings", [])[:5]
                contraindications = profile.get("contraindications", [])[:5]
                source_provenance = [s.name for s in sources]
        except Exception:
            pass

    if not precautions and not contraindications:
        return {
            "medicine": target_name,
            "found": False,
            "precautions": [],
            "contraindications": [],
            "adverse_effects": [],
            "source_provenance": source_provenance,
            "uncertainty": f"No verified local or external pharmacopeia monograph found for '{target_name}'.",
        }

    return {
        "medicine": target_name,
        "found": True,
        "precautions": precautions,
        "contraindications": contraindications,
        "adverse_effects": adverse_effects,
        "source_provenance": source_provenance,
    }


# Gemini Tool Function Declarations metadata for function calling
GEMINI_CLINICAL_TOOLS = [
    {
        "name": "search_medicine_database",
        "description": "Searches the MedLens database for a medicine brand name or active chemical salt to retrieve formulation, dosage, and manufacturer.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "query": {
                    "type": "STRING",
                    "description": "Medicine brand name (e.g., 'Dolo 650', 'Combiflam', 'Pan 40') or generic salt name (e.g., 'Paracetamol').",
                }
            },
            "required": ["query"],
        },
    },
    {
        "name": "check_drug_interaction",
        "description": "Checks clinical drug-drug interactions and duplicate therapy risks between two medicines or active ingredients.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "drug_a": {
                    "type": "STRING",
                    "description": "First medicine brand or active ingredient (e.g., 'Dolo 650' or 'Paracetamol').",
                },
                "drug_b": {
                    "type": "STRING",
                    "description": "Second medicine brand or active ingredient (e.g., 'Combiflam' or 'Ibuprofen').",
                },
            },
            "required": ["drug_a", "drug_b"],
        },
    },
    {
        "name": "get_monograph_safety",
        "description": "Retrieves clinical safety guidelines, boxed warnings, precautions, and contraindications for a medicine or chemical salt.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "drug_or_salt": {
                    "type": "STRING",
                    "description": "Medicine brand name or active ingredient name to look up.",
                }
            },
            "required": ["drug_or_salt"],
        },
    },
]
