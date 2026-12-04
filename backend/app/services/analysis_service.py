"""End-to-end medicine packaging analysis pipeline service.

Orchestrates:
1. Image preprocessing and blur/format diagnostics (ML-024, ML-025)
2. OCR text extraction with fallback resilience (ML-026, ML-027)
3. Rule-based entity parsing (ML-062)
4. Multi-tier INN canonical normalization (ML-063)
5. Clinical database monograph matching
6. Multidimensional confidence calculation
7. Full persistence into SQLite/PostgreSQL (ML-030, ML-031, ML-032, ML-033)
"""

from __future__ import annotations

import asyncio
import inspect
import json
import logging
import re
import time
import uuid
import hashlib
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.models.analysis import Analysis, ExtractedEntityModel, AnalysisSource
from app.models.product import Product, Ingredient, ProductIngredient
from app.models.clinical import ClinicalInformation, Source, DrugInteraction
from app.schemas.analysis import (
    AnalysisConfirmRequest,
    AnalysisResponse,
    MultidimensionalConfidence,
)
from app.schemas.ocr import OCRMetadata
from app.schemas.common import VerificationState, RoleType
from app.schemas.product import (
    ProductReport,
    IngredientReport,
    SafetyProfile,
    StrengthSchema,
    EvidenceSourceSchema,
)
from app.services.image_processing.preprocessor import ImagePreprocessor, PreprocessedImage
from app.services.ocr.dispatcher import OCRDispatcher
from app.services.extraction.rule_baseline import RuleBasedExtractor, RuleExtractionResult
from app.services.normalization.inn_normalizer import (
    INNNormalizer,
    NormalizationResult,
    build_alias_map_from_db_records,
)
from app.repositories.ingredient_repository import IngredientRepository
from app.repositories.product_repository import ProductRepository
from app.services.scoring.confidence import (
    ScoringInput,
    compute_confidence,
    determine_verification_state,
)
from app.services.references.coordinator import ReferenceCoordinator
from app.services.references.cache import ReferenceCache
from app.services.references.indian_adapter import INDIAN_PHARMACOPOEIA_REGISTRY

logger = logging.getLogger(__name__)

_SCHEDULE_PRIORITY = {
    "Schedule X": 4,
    "Schedule H1": 3,
    "Schedule H": 2,
    "Schedule G": 1,
    "OTC / Schedule G": 1,
    "OTC": 0,
}


def _resolve_regulatory_schedule(
    extracted_schedule: Optional[str],
    active_ingredients: List[IngredientReport],
) -> Optional[str]:
    """Returns extracted regulatory schedule or falls back to Indian Pharmacopoeia registry."""
    if extracted_schedule:
        return extracted_schedule

    best_schedule: Optional[str] = None
    best_rank = -1
    for ing in active_ingredients:
        cname = (ing.canonical_name or "").strip().lower()
        if not cname:
            continue
        entry = INDIAN_PHARMACOPOEIA_REGISTRY.get(cname)
        if not entry:
            first_word = cname.split()[0] if cname.split() else ""
            entry = INDIAN_PHARMACOPOEIA_REGISTRY.get(first_word)
        if entry:
            sched = entry.get("schedule")
            if sched:
                rank = _SCHEDULE_PRIORITY.get(sched, 1)
                if rank > best_rank:
                    best_rank = rank
                    best_schedule = sched
    return best_schedule

_ALIAS_MAP_CACHE: Optional[Tuple[float, Dict[str, Tuple[str, str]]]] = None
_ALIAS_CACHE_TTL_SECONDS = 60.0


class AnalysisPipelineService:
    """Production service uniting image diagnostics, OCR, extraction, normalization, and persistence."""

    def __init__(
        self,
        db_session: AsyncSession,
        preprocessor: Optional[ImagePreprocessor] = None,
        ocr_dispatcher: Optional[OCRDispatcher] = None,
        rule_extractor: Optional[RuleBasedExtractor] = None,
        inn_normalizer: Optional[INNNormalizer] = None,
        reference_coordinator: Optional[ReferenceCoordinator] = None,
    ):
        self.session = db_session
        self.preprocessor = preprocessor or ImagePreprocessor()
        self.ocr_dispatcher = ocr_dispatcher or OCRDispatcher()
        self._has_custom_extractor = rule_extractor is not None
        self._has_custom_normalizer = inn_normalizer is not None
        self.rule_extractor = rule_extractor or RuleBasedExtractor()
        self.inn_normalizer = inn_normalizer or INNNormalizer()
        self.reference_coordinator = reference_coordinator or ReferenceCoordinator(
            cache=ReferenceCache(session=db_session)
        )

    async def _ensure_db_aliases_loaded(self) -> None:
        """Loads IngredientAlias rows from DB into RuleBasedExtractor and INNNormalizer (cached 60s)."""
        global _ALIAS_MAP_CACHE
        if self._has_custom_extractor and self._has_custom_normalizer:
            return
        now = time.monotonic()
        if _ALIAS_MAP_CACHE and (now - _ALIAS_MAP_CACHE[0]) < _ALIAS_CACHE_TTL_SECONDS:
            alias_map = _ALIAS_MAP_CACHE[1]
        else:
            try:
                aliases = await IngredientRepository(self.session).get_all_aliases()
                alias_map = build_alias_map_from_db_records(aliases)
                _ALIAS_MAP_CACHE = (now, alias_map)
            except Exception as exc:
                logger.debug("Alias DB preload skipped: %s", exc)
                return

        if not self._has_custom_extractor:
            self.rule_extractor = RuleBasedExtractor(alias_map=alias_map)
        if not self._has_custom_normalizer:
            self.inn_normalizer = INNNormalizer(alias_map=alias_map)

    @staticmethod
    def _extract_search_tokens(raw_text: str) -> List[str]:
        """Extracts candidate brand search tokens from OCR or manual query text."""
        tokens: List[str] = []
        raw_lower = raw_text.lower()
        normalized_sep = re.sub(r"([a-z]+)1(\d{2,4})\b", r"\1 \2", raw_lower)
        for source in (raw_lower, normalized_sep):
            for tok in re.findall(r"[a-z0-9][a-z0-9\-]{2,}", source):
                tokens.append(tok)
                if "-" in tok:
                    tokens.extend(part for part in tok.split("-") if len(part) >= 3)
        return list(dict.fromkeys(tokens))

    async def _transcribe_with_gemini_vision(
        self, raw_bytes: bytes, api_key: str
    ) -> Optional[str]:
        """Optional BYOK Gemini Vision fallback for severely degraded/curved packaging OCR."""
        cleaned_key = (api_key or "").strip()
        if not cleaned_key.startswith("AIzaSy"):
            return None
        try:
            from google import genai
            from google.genai import types

            client = genai.Client(api_key=cleaned_key)
            prompt = (
                "Transcribe ONLY the exact visible medicine brand name, active ingredients, and strength "
                "printed on this packaging image as plain text. Do not invent or guess unseen details."
            )
            image_part = types.Part.from_bytes(data=raw_bytes, mime_type="image/jpeg")
            aio_models = getattr(getattr(client, "aio", None), "models", None)
            if aio_models is not None and hasattr(aio_models, "generate_content"):
                resp = aio_models.generate_content(
                    model="gemini-2.5-flash",
                    contents=[prompt, image_part],
                    config=types.GenerateContentConfig(temperature=0.0),
                )
                if inspect.isawaitable(resp):
                    resp = await resp
            else:
                resp = await asyncio.to_thread(
                    client.models.generate_content,
                    model="gemini-2.5-flash",
                    contents=[prompt, image_part],
                    config=types.GenerateContentConfig(temperature=0.0),
                )
            text = (getattr(resp, "text", None) or "").strip()
            return text or None
        except Exception as exc:
            logger.warning("Gemini Vision OCR fallback failed: %s", exc)
            return None

    async def process_image(
        self,
        raw_bytes: bytes,
        analysis_id: Optional[str] = None,
        requested_ocr_engine: Optional[str] = None,
        session_id: Optional[str] = None,
        allow_mock_ocr: bool = False,
        gemini_api_key: Optional[str] = None,
        progress_callback: Optional[Callable[[str, int, str], Awaitable[None]]] = None,
    ) -> AnalysisResponse:
        """Executes full zero-hallucination analysis pipeline and persists report."""
        start_time = time.perf_counter()
        target_id = analysis_id or str(uuid.uuid4())

        async def _emit(stage: str, pct: int, msg: str) -> None:
            if progress_callback is not None:
                await progress_callback(stage, pct, msg)

        await self._ensure_db_aliases_loaded()

        # Step 1: Image Preprocessing offloaded from event loop (ML-024, ML-025)
        await _emit("preprocessing", 20, "Validating image & enhancing label contrast...")
        preprocessed: PreprocessedImage = await asyncio.to_thread(self.preprocessor.process, raw_bytes)
        image_quality = preprocessed.quality

        # Step 2: OCR Dispatching offloaded from event loop (ML-026, ML-027)
        await _emit("ocr", 45, "Extracting packaging text via OCR...")
        ocr_result = await asyncio.to_thread(
            self.ocr_dispatcher.extract,
            image_bytes=preprocessed.processed_bytes,
            pil_image=preprocessed.pil_image,
            np_array=preprocessed.np_array,
            requested_engine=requested_ocr_engine,
            allow_mock=allow_mock_ocr,
            raw_pil_image=preprocessed.raw_pil_image,
        )
        raw_text = ocr_result.full_text

        # Reclaim image memory immediately to stay well below 512MB RAM budget
        del preprocessed
        import gc
        gc.collect()

        is_mock_ocr = (ocr_result.engine_name == "mock")
        ocr_metadata = OCRMetadata(
            engine_name=ocr_result.engine_name,
            engine_version=ocr_result.engine_version,
            is_mock=is_mock_ocr,
            requested_engine=ocr_result.requested_engine,
            fallback_used=ocr_result.fallback_used,
            mean_confidence=ocr_result.mean_confidence,
            execution_time_ms=ocr_result.execution_time_ms,
        )

        # Step 3: Entity Extraction (ML-062)
        await _emit("grounding", 70, "Extracting entities & grounding pharmacopeia monographs...")
        extraction: RuleExtractionResult = self.rule_extractor.extract(raw_text)
        vision_fallback_used = False
        if (
            gemini_api_key
            and not is_mock_ocr
            and (ocr_result.mean_confidence < 0.55 or not extraction.ingredients)
        ):
            vision_text = await self._transcribe_with_gemini_vision(raw_bytes, gemini_api_key)
            if vision_text:
                vision_ext = self.rule_extractor.extract(vision_text)
                if len(vision_ext.ingredients) > len(extraction.ingredients):
                    extraction = vision_ext
                    raw_text = f"{raw_text}\n{vision_text}".strip()
                    vision_fallback_used = True

        # Step 4: Canonical Normalization & Database Grounding (ML-063)
        active_ingredients: List[IngredientReport] = []
        evidence_sources: List[EvidenceSourceSchema] = []
        contraindications_set = set()
        indications_set = set()
        warnings_set = set()
        adverse_effects_set = set()
        uncertainties: List[str] = list(image_quality.warnings)

        if is_mock_ocr:
            uncertainties.append(
                "NOTICE: Mock OCR engine was used for this scan. Extracted text and entities are simulated test fixtures, not real optical packaging recognition."
            )
        if vision_fallback_used:
            uncertainties.append(
                "Low-confidence primary OCR was supplemented by Gemini Vision transcription and grounded against the pharmacopeia database."
            )

        primary_norm: Optional[NormalizationResult] = None
        has_canonical_grounding = False
        per_scan_external_cache: Dict[str, Any] = {}
        matched_ingredient_ids: List[str] = []

        for ing in extraction.ingredients:
            raw_name = ing.get("raw_ingredient") or ing.get("raw_name") or ing.get("canonical_name") or ""
            norm_res = self.inn_normalizer.normalize(raw_name)
            if primary_norm is None:
                primary_norm = norm_res

            canonical_name = norm_res.canonical_name or raw_name or "Unidentified Substance"

            # Query database for clinical monograph of this canonical ingredient
            stmt = select(Ingredient).where(Ingredient.preferred_name == canonical_name)
            db_res = await self.session.execute(stmt)
            canonical_db_entry = db_res.scalar_one_or_none()

            # Strength parsing
            strength_schema: Optional[StrengthSchema] = None
            strength_dict = ing.get("strength")
            if strength_dict:
                strength_schema = StrengthSchema(
                    raw_text=strength_dict.get("raw_text", ""),
                    numeric_value=float(strength_dict.get("numeric_value", 0.0)) if strength_dict.get("numeric_value") else None,
                    unit=strength_dict.get("unit", "mg"),
                    basis=strength_dict.get("basis") or extraction.strength_basis,
                )

            # Grounding and safety accumulation from clinical_information table
            if canonical_db_entry:
                has_canonical_grounding = True
                matched_ingredient_ids.append(canonical_db_entry.id)
                stmt_claims = (
                    select(ClinicalInformation)
                    .where(
                        ClinicalInformation.subject_type == "ingredient",
                        ClinicalInformation.subject_id == canonical_db_entry.id,
                    )
                    .options(selectinload(ClinicalInformation.source))
                )
                res_claims = await self.session.execute(stmt_claims)
                claims = res_claims.scalars().all()

                for cl in claims:
                    if cl.category == "contraindication":
                        contraindications_set.add(cl.claim_text)
                    elif cl.category == "purpose":
                        indications_set.add(cl.claim_text)
                    elif cl.category == "adverse_effect":
                        adverse_effects_set.add(cl.claim_text)
                    elif cl.category == "precaution":
                        warnings_set.add(cl.claim_text)

                    if cl.source:
                        evidence_sources.append(
                            EvidenceSourceSchema(
                                name=cl.source.source_name,
                                url=cl.source.source_url,
                                source_id=cl.source.id,
                                jurisdiction=cl.source.jurisdiction,
                            )
                        )
            else:
                uncertainties.append(
                    f"Ingredient '{raw_name}' ({canonical_name}) has no local clinical monograph on file."
                )

            # Query external reference authorities (openFDA, PubChem, Indian Pharmacopoeia / CDSCO)
            try:
                if canonical_name not in per_scan_external_cache:
                    per_scan_external_cache[canonical_name] = await self.reference_coordinator.lookup_ingredient(canonical_name)
                ext_lookups = per_scan_external_cache[canonical_name]
                ext_sources = self.reference_coordinator.build_evidence_sources(ext_lookups)
                clinical_profile = self.reference_coordinator.consolidate_clinical_profile(ext_lookups)

                existing_urls = {s.url for s in evidence_sources}
                for s in ext_sources:
                    if s.url not in existing_urls:
                        evidence_sources.append(s)
                        existing_urls.add(s.url)

                for w in clinical_profile.get("warnings", []):
                    warnings_set.add(w)
                for c in clinical_profile.get("contraindications", []):
                    contraindications_set.add(c)
                for ind in clinical_profile.get("indications", []):
                    indications_set.add(ind)
                for adv in clinical_profile.get("adverse_reactions", []):
                    adverse_effects_set.add(adv)
            except Exception as exc:
                logger.warning("External reference resolution failed for %s: %s", canonical_name, exc)

            active_ingredients.append(
                IngredientReport(
                    canonical_name=canonical_name,
                    raw_label_text=raw_name,
                    strength=strength_schema or StrengthSchema(raw_text="q.s.", unit="q.s."),
                    role=RoleType.ACTIVE,
                    confidence=round(norm_res.confidence, 2),
                    explanation=f"{canonical_name} active therapeutic pharmaceutical substance.",
                    therapeutic_purpose=f"Symptomatic or clinical management involving {canonical_name}.",
                    evidence_sources=list(evidence_sources),
                )
            )

        # Consolidate and deduplicate active ingredients by canonical name
        deduped_active: Dict[str, IngredientReport] = {}
        for ing_rep in active_ingredients:
            cname = ing_rep.canonical_name
            if cname not in deduped_active:
                deduped_active[cname] = ing_rep
            else:
                existing = deduped_active[cname]
                # If current has a numeric strength and existing doesn't, upgrade to the specific strength
                if (ing_rep.strength and ing_rep.strength.numeric_value is not None) and (
                    not existing.strength or existing.strength.numeric_value is None
                ):
                    deduped_active[cname] = ing_rep
        active_ingredients = list(deduped_active.values())

        # Fallback if no ingredients extracted
        if not active_ingredients:
            uncertainties.append("No active therapeutic ingredients could be parsed from packaging text.")

        # Commercial Product Brand Name Lookup via indexed candidate query (no full-table load)
        prod_repo = ProductRepository(self.session)
        candidate_tokens = self._extract_search_tokens(raw_text)
        all_products = await prod_repo.find_matching_candidates(
            tokens=candidate_tokens,
            ingredient_ids=matched_ingredient_ids or None,
            limit=25,
        )

        matched_product: Optional[Product] = None
        raw_lower = raw_text.lower()
        raw_alphanumeric = re.sub(r"[^a-z0-9]", "", raw_lower)
        # Normalize common OCR glyph artifacts where '1' or punctuation splits a brand and dosage (e.g. "pan140" -> "pan 40")
        raw_normalized_separators = re.sub(r"([a-z]+)1(\d{2,4})\b", r"\1 \2", raw_lower)

        # 1. Exact or alphanumeric normalized match
        for p in all_products:
            p_brand = p.brand_name.lower()
            p_alphanumeric = re.sub(r"[^a-z0-9]", "", p_brand)
            if (
                p_brand in raw_lower
                or p_brand in raw_normalized_separators
                or (len(p_alphanumeric) >= 3 and p_alphanumeric in raw_alphanumeric)
            ):
                matched_product = p
                break

        # 2. Heuristic OCR artifact correction (handles "Pan 40", "Pan-40", "Dolo 650", etc.)
        if not matched_product:
            for p in all_products:
                m = re.match(r"^([a-zA-Z]+)[\s\-_]*(\d+)$", p.brand_name.strip())
                if m:
                    prefix = m.group(1).lower()
                    num = m.group(2)
                    pattern = rf"\b{re.escape(prefix)}[1|l'®\-_ ]*{re.escape(num)}\b"
                    if re.search(pattern, raw_lower, re.IGNORECASE) or re.search(pattern, raw_normalized_separators, re.IGNORECASE):
                        matched_product = p
                        break

        # 3. Manufacturer + Ingredient correlation match if visible on label
        if not matched_product and active_ingredients:
            for p in all_products:
                if p.manufacturer and p.manufacturer.lower() in raw_lower:
                    p_tokens = set(re.findall(r"[a-z0-9]+", p.brand_name.lower()))
                    raw_tokens = set(re.findall(r"[a-z0-9]+", raw_lower))
                    if p_tokens.intersection(raw_tokens):
                        matched_product = p
                        break

        if matched_product:
            product_id = matched_product.id
            detected_name = matched_product.brand_name
            manufacturer = matched_product.manufacturer
            dosage_form = matched_product.dosage_form or extraction.dosage_form or "Tablet"
            is_verified = True

            # Retrieve product-specific clinical claims & deep evidence provenance (ML-013)
            stmt_prod_claims = (
                select(ClinicalInformation)
                .where(
                    ClinicalInformation.subject_type == "product",
                    ClinicalInformation.subject_id == matched_product.id,
                )
                .options(selectinload(ClinicalInformation.source))
            )
            res_prod_claims = await self.session.execute(stmt_prod_claims)
            for pcl in res_prod_claims.scalars().all():
                if pcl.category == "contraindication":
                    contraindications_set.add(pcl.claim_text)
                elif pcl.category == "purpose":
                    indications_set.add(pcl.claim_text)
                elif pcl.category == "adverse_effect":
                    adverse_effects_set.add(pcl.claim_text)
                elif pcl.category == "precaution":
                    warnings_set.add(pcl.claim_text)
                if pcl.source:
                    evidence_sources.append(
                        EvidenceSourceSchema(
                            name=pcl.source.source_name,
                            url=pcl.source.source_url,
                            source_id=pcl.source.id,
                            jurisdiction=pcl.source.jurisdiction,
                        )
                    )
        else:
            first_line = ocr_result.lines[0].text if ocr_result.lines else "Medicine Packaging Scan"
            product_id = None
            detected_raw = first_line.split()[0] if first_line else (primary_norm.canonical_name if primary_norm else "Analyzed Medicine")
            # Correct OCR artifact like PAN140 -> Pan 40 even in fallback
            detected_name = re.sub(r"^([a-zA-Z]+)1(\d{2,4})$", r"\1 \2", detected_raw)
            manufacturer = None
            dosage_form = extraction.dosage_form or "Tablet"
            is_verified = (primary_norm is not None and primary_norm.match_type in {"exact_alias", "exact_raw"})

        regulatory_schedule = _resolve_regulatory_schedule(
            getattr(extraction, "regulatory_schedule", None),
            active_ingredients,
        )
        batch_number = getattr(extraction, "batch_number", None)
        expiry_date = getattr(extraction, "expiry_date", None)
        is_expired = getattr(extraction, "is_expired", None)

        if is_expired is True:
            expired_warning = (
                f"EXPIRED MEDICATION WARNING: Detected expiry date ({expiry_date or 'on strip'}) "
                "appears to be in the past; verify the physical packaging before consumption."
            )
            if expired_warning not in uncertainties:
                uncertainties.append(expired_warning)

        product_report = ProductReport(
            id=product_id,
            detected_name=detected_name,
            dosage_form=dosage_form,
            manufacturer=manufacturer,
            is_verified=is_verified,
            batch_number=batch_number,
            expiry_date=expiry_date,
            regulatory_schedule=regulatory_schedule,
            is_expired=is_expired,
        )

        purpose_summary = " | ".join(sorted(indications_set)) if indications_set else "Symptomatic relief and therapeutic treatment as directed by physician."
        safety_profile = SafetyProfile(
            purpose_summary=purpose_summary,
            precautions=sorted(list(warnings_set)) if warnings_set else ["Use only as directed by a healthcare professional."],
            contraindications=sorted(list(contraindications_set)) if contraindications_set else ["Hypersensitivity to active ingredients."],
            adverse_effects=sorted(list(adverse_effects_set)) if adverse_effects_set else ["Consult physician if adverse symptoms persist."],
        )

        # Step 5: Multidimensional Confidence Scoring (Blueprint Section 08.4)
        low_conf_tokens = sum(
            1 for ln in (ocr_result.lines or []) for tok in (ln.tokens or []) if tok.confidence < 0.70
        )
        if not low_conf_tokens and ocr_result.lines:
            low_conf_tokens = sum(len(ln.text.split()) for ln in ocr_result.lines if ln.confidence < 0.70)

        scoring_input = ScoringInput()
        scoring_input.ocr_word_count = len(raw_text.split())
        scoring_input.ocr_low_confidence_tokens = low_conf_tokens
        scoring_input.ocr_engine_reported_score = ocr_result.mean_confidence
        scoring_input.image_quality_flag = not image_quality.is_blurry
        scoring_input.ingredients_detected = len(active_ingredients)
        scoring_input.ingredients_with_strength = sum(
            1 for i in active_ingredients if i.strength and i.strength.numeric_value is not None
        )
        scoring_input.composition_header_found = extraction.composition_header_found
        scoring_input.identity_match_method = primary_norm.match_type if primary_norm else "none"
        scoring_input.identity_match_score = primary_norm.confidence if primary_norm else 0.0
        scoring_input.total_claims = (
            len(contraindications_set) + len(indications_set) + len(warnings_set) + len(adverse_effects_set)
        )
        scoring_input.claims_with_source = min(scoring_input.total_claims, len(evidence_sources))

        confidence_ratings = compute_confidence(scoring_input)
        verification_state = determine_verification_state(confidence_ratings)

        elapsed_ms = int((time.perf_counter() - start_time) * 1000)

        # Deduplicate sources by source_id or URL
        unique_sources: List[EvidenceSourceSchema] = []
        seen_keys = set()
        for src in evidence_sources:
            dedup_key = src.source_id or src.url
            if dedup_key not in seen_keys:
                seen_keys.add(dedup_key)
                unique_sources.append(src)

        report = AnalysisResponse(
            analysis_id=target_id,
            status=verification_state,
            processing_time_ms=elapsed_ms,
            confidence=confidence_ratings,
            product=product_report,
            active_ingredients=active_ingredients,
            inactive_ingredients=[],
            safety_profile=safety_profile,
            uncertainties=uncertainties,
            audit_hash=image_quality.sha256,
            ocr_metadata=ocr_metadata,
            sources=unique_sources,
            batch_number=batch_number,
            expiry_date=expiry_date,
            regulatory_schedule=regulatory_schedule,
            is_expired=is_expired,
        )

        # Step 6: Persist in SQLite / PostgreSQL (ML-030, ML-031, ML-032)
        existing_record = await self.session.get(Analysis, target_id)
        if existing_record:
            existing_record.session_id = session_id or existing_record.session_id
            existing_record.status = verification_state.value
            existing_record.stage = "completed"
            existing_record.progress_pct = 100
            existing_record.error_detail = None
            existing_record.image_sha256 = image_quality.sha256
            existing_record.processing_time_ms = elapsed_ms
            existing_record.confidence_aggregate = confidence_ratings.identity_confidence
            existing_record.model_version = "v0.2.0-pipeline"
            existing_record.report_json = report.model_dump_json()
        else:
            analysis_record = Analysis(
                id=target_id,
                session_id=session_id,
                status=verification_state.value,
                stage="completed",
                progress_pct=100,
                image_sha256=image_quality.sha256,
                processing_time_ms=elapsed_ms,
                confidence_aggregate=confidence_ratings.identity_confidence,
                model_version="v0.2.0-pipeline",
                report_json=report.model_dump_json(),
            )
            self.session.add(analysis_record)

        # Persist extracted entity tokens cleanly within column bounds
        for entity_cand in extraction.extracted_entities:
            norm_val = entity_cand.normalized_value[:255] if entity_cand.normalized_value else None
            entity_model = ExtractedEntityModel(
                analysis_id=target_id,
                entity_type=(entity_cand.label or "UNKNOWN")[:50],
                raw_text=(entity_cand.raw_text or "")[:255],
                normalized_candidate=norm_val,
                confidence=entity_cand.confidence,
                verification_status=verification_state.value,
            )
            self.session.add(entity_model)

        await self.session.commit()
        await _emit("completed", 100, "Verification report ready.")
        return report

    async def process_text(
        self,
        text_query: str,
        analysis_id: Optional[str] = None,
        session_id: Optional[str] = None,
    ) -> AnalysisResponse:
        """Processes manual medicine brand or generic text query and produces structured clinical verification report."""
        start_time = time.perf_counter()
        target_id = analysis_id or str(uuid.uuid4())
        raw_text = text_query.strip()
        text_sha256 = hashlib.sha256(raw_text.encode("utf-8")).hexdigest()

        await self._ensure_db_aliases_loaded()

        active_ingredients: List[IngredientReport] = []
        evidence_sources: List[EvidenceSourceSchema] = []
        contraindications_set = set()
        indications_set = set()
        warnings_set = set()
        adverse_effects_set = set()
        uncertainties: List[str] = []
        per_scan_external_cache: Dict[str, Any] = {}

        # 1. Product Brand Search via indexed candidate lookup
        prod_repo = ProductRepository(self.session)
        search_tokens = self._extract_search_tokens(raw_text)
        if raw_text and raw_text not in search_tokens:
            search_tokens.insert(0, raw_text)
        all_products = await prod_repo.find_matching_candidates(tokens=search_tokens, limit=25)

        matched_product: Optional[Product] = None
        raw_lower = raw_text.lower()
        raw_alphanumeric = re.sub(r"[^a-z0-9]", "", raw_lower)

        for p in all_products:
            p_brand = p.brand_name.lower()
            p_alphanumeric = re.sub(r"[^a-z0-9]", "", p_brand)
            if (
                p_brand == raw_lower
                or p_brand in raw_lower
                or (len(raw_lower) >= 3 and raw_lower in p_brand)
                or (len(p_alphanumeric) >= 3 and p_alphanumeric in raw_alphanumeric)
            ):
                matched_product = p
                break

        product_ingredients_data: List[Dict[str, Any]] = []
        extraction: Optional[RuleExtractionResult] = None

        if matched_product:
            stmt_comp = (
                select(ProductIngredient)
                .where(ProductIngredient.product_id == matched_product.id)
                .options(selectinload(ProductIngredient.ingredient))
            )
            res_comp = await self.session.execute(stmt_comp)
            comps = res_comp.scalars().all()
            for comp in comps:
                ing_name = comp.ingredient.preferred_name if comp.ingredient else "Active Substance"
                product_ingredients_data.append({
                    "raw_ingredient": ing_name,
                    "canonical_name": ing_name,
                    "strength": {
                        "raw_text": f"{comp.strength_numeric or ''} {comp.strength_unit or ''}".strip(),
                        "numeric_value": comp.strength_numeric,
                        "unit": comp.strength_unit or "mg",
                        "basis": comp.strength_basis or "per unit",
                    }
                })

        # 2. If no matched product compositions found, fall back to rule-based entity extraction
        if not product_ingredients_data:
            extraction = self.rule_extractor.extract(raw_text)
            product_ingredients_data = extraction.ingredients

        # 3. If still empty, attempt direct INN normalization on the raw query itself
        if not product_ingredients_data:
            direct_norm = self.inn_normalizer.normalize(raw_text)
            if direct_norm and direct_norm.canonical_name:
                product_ingredients_data.append({
                    "raw_ingredient": raw_text,
                    "canonical_name": direct_norm.canonical_name,
                    "strength": {"raw_text": "Standard", "unit": "mg"},
                })

        grounded = await self._ground_ingredients_and_product(
            product_ingredients_data=product_ingredients_data,
            matched_product=matched_product,
            fallback_product_name=raw_text.title(),
            uncertainties=uncertainties,
            per_scan_external_cache=per_scan_external_cache,
            extracted_batch_number=getattr(extraction, "batch_number", None) if extraction else None,
            extracted_expiry_date=getattr(extraction, "expiry_date", None) if extraction else None,
            extracted_regulatory_schedule=getattr(extraction, "regulatory_schedule", None) if extraction else None,
            extracted_is_expired=getattr(extraction, "is_expired", None) if extraction else None,
        )

        active_ingredients = grounded["active_ingredients"]
        product_report = grounded["product_report"]
        safety_profile = grounded["safety_profile"]
        unique_sources = grounded["unique_sources"]
        primary_norm = grounded["primary_norm"]

        scoring_input = ScoringInput()
        scoring_input.ocr_word_count = len(raw_text.split())
        scoring_input.ocr_engine_reported_score = 1.0
        scoring_input.image_quality_flag = True
        scoring_input.ingredients_detected = len(active_ingredients)
        scoring_input.ingredients_with_strength = sum(
            1 for i in active_ingredients if i.strength and i.strength.numeric_value is not None
        )
        scoring_input.composition_header_found = True
        scoring_input.identity_match_method = (
            primary_norm.match_type
            if primary_norm
            else ("exact_alias" if matched_product else "none")
        )
        scoring_input.identity_match_score = primary_norm.confidence if primary_norm else (1.0 if matched_product else 0.0)
        scoring_input.total_claims = grounded["total_claims"]
        scoring_input.claims_with_source = grounded["claims_with_source"]

        confidence_ratings = compute_confidence(scoring_input)
        confidence_ratings.ocr_quality = 1.0
        verification_state = determine_verification_state(confidence_ratings)
        if (matched_product or active_ingredients) and verification_state == VerificationState.UNABLE_TO_VERIFY:
            verification_state = VerificationState.PARTIALLY_VERIFIED

        elapsed_ms = int((time.perf_counter() - start_time) * 1000)

        ocr_meta = OCRMetadata(
            engine_name="manual_input_fallback",
            engine_version="v1.0-multimodal",
            is_mock=False,
            mean_confidence=1.0,
            execution_time_ms=elapsed_ms,
        )

        report = AnalysisResponse(
            analysis_id=target_id,
            status=verification_state,
            processing_time_ms=elapsed_ms,
            confidence=confidence_ratings,
            product=product_report,
            active_ingredients=active_ingredients,
            inactive_ingredients=[],
            safety_profile=safety_profile,
            uncertainties=uncertainties,
            audit_hash=text_sha256,
            ocr_metadata=ocr_meta,
            sources=unique_sources,
            batch_number=grounded["batch_number"],
            expiry_date=grounded["expiry_date"],
            regulatory_schedule=grounded["regulatory_schedule"],
            is_expired=grounded["is_expired"],
        )

        analysis_record = Analysis(
            id=target_id,
            session_id=session_id,
            status=verification_state.value,
            image_sha256=text_sha256,
            processing_time_ms=elapsed_ms,
            confidence_aggregate=confidence_ratings.identity_confidence,
            model_version="v0.2.0-manual-fallback",
            report_json=report.model_dump_json(),
        )
        self.session.add(analysis_record)
        await self.session.commit()
        return report

    async def _ground_ingredients_and_product(
        self,
        *,
        product_ingredients_data: List[Dict[str, Any]],
        matched_product: Optional[Product],
        fallback_product_name: str,
        uncertainties: List[str],
        per_scan_external_cache: Dict[str, Any],
        extracted_batch_number: Optional[str] = None,
        extracted_expiry_date: Optional[str] = None,
        extracted_regulatory_schedule: Optional[str] = None,
        extracted_is_expired: Optional[bool] = None,
        fallback_dosage_form: str = "Tablet / Oral Formulation",
        fallback_manufacturer: Optional[str] = None,
        fallback_unmatched_query: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Normalizes ingredients, grounds DB/external clinical claims, and builds ProductReport & SafetyProfile."""
        active_ingredients: List[IngredientReport] = []
        evidence_sources: List[EvidenceSourceSchema] = []
        contraindications_set = set()
        indications_set = set()
        warnings_set = set()
        adverse_effects_set = set()
        primary_norm: Optional[NormalizationResult] = None

        for ing in product_ingredients_data:
            raw_name = ing.get("raw_ingredient") or ing.get("canonical_name") or fallback_product_name
            norm_res = self.inn_normalizer.normalize(raw_name)
            if primary_norm is None:
                primary_norm = norm_res

            canonical_name = norm_res.canonical_name or ing.get("canonical_name") or raw_name

            stmt_ing = select(Ingredient).where(Ingredient.preferred_name == canonical_name)
            db_res = await self.session.execute(stmt_ing)
            canonical_db_entry = db_res.scalar_one_or_none()

            strength_schema: Optional[StrengthSchema] = None
            strength_dict = ing.get("strength")
            if strength_dict:
                strength_schema = StrengthSchema(
                    raw_text=strength_dict.get("raw_text", ""),
                    numeric_value=float(strength_dict.get("numeric_value", 0.0)) if strength_dict.get("numeric_value") is not None else None,
                    unit=strength_dict.get("unit", "mg"),
                    basis=strength_dict.get("basis", "per unit"),
                )

            if canonical_db_entry:
                stmt_claims = (
                    select(ClinicalInformation)
                    .where(
                        ClinicalInformation.subject_type == "ingredient",
                        ClinicalInformation.subject_id == canonical_db_entry.id,
                    )
                    .options(selectinload(ClinicalInformation.source))
                )
                res_claims = await self.session.execute(stmt_claims)
                claims = res_claims.scalars().all()

                for cl in claims:
                    if cl.category == "contraindication":
                        contraindications_set.add(cl.claim_text)
                    elif cl.category == "purpose":
                        indications_set.add(cl.claim_text)
                    elif cl.category == "adverse_effect":
                        adverse_effects_set.add(cl.claim_text)
                    elif cl.category == "precaution":
                        warnings_set.add(cl.claim_text)

                    if cl.source:
                        evidence_sources.append(
                            EvidenceSourceSchema(
                                name=cl.source.source_name,
                                url=cl.source.source_url,
                                source_id=cl.source.id,
                                jurisdiction=cl.source.jurisdiction,
                            )
                        )
            else:
                uncertainties.append(
                    f"Ingredient '{raw_name}' ({canonical_name}) has no local clinical monograph on file."
                )

            try:
                if canonical_name not in per_scan_external_cache:
                    per_scan_external_cache[canonical_name] = await self.reference_coordinator.lookup_ingredient(canonical_name)
                ext_lookups = per_scan_external_cache[canonical_name]
                ext_sources = self.reference_coordinator.build_evidence_sources(ext_lookups)
                clinical_profile = self.reference_coordinator.consolidate_clinical_profile(ext_lookups)

                existing_urls = {s.url for s in evidence_sources}
                for s in ext_sources:
                    if s.url not in existing_urls:
                        evidence_sources.append(s)
                        existing_urls.add(s.url)

                for w in clinical_profile.get("warnings", []):
                    warnings_set.add(w)
                for c in clinical_profile.get("contraindications", []):
                    contraindications_set.add(c)
                for ind in clinical_profile.get("indications", []):
                    indications_set.add(ind)
                for adv in clinical_profile.get("adverse_reactions", []):
                    adverse_effects_set.add(adv)
            except Exception as exc:
                logger.warning("External reference resolution failed for %s: %s", canonical_name, exc)

            active_ingredients.append(
                IngredientReport(
                    canonical_name=canonical_name,
                    raw_label_text=raw_name,
                    strength=strength_schema or StrengthSchema(raw_text="q.s.", unit="q.s."),
                    role=RoleType.ACTIVE,
                    confidence=round(norm_res.confidence, 2) if norm_res else 1.0,
                    explanation=f"{canonical_name} active therapeutic pharmaceutical substance.",
                    therapeutic_purpose=f"Symptomatic or clinical management involving {canonical_name}.",
                    evidence_sources=list(evidence_sources),
                )
            )

        # Consolidate and deduplicate active ingredients
        deduped_active: Dict[str, IngredientReport] = {}
        for ing_rep in active_ingredients:
            cname = ing_rep.canonical_name
            if cname not in deduped_active:
                deduped_active[cname] = ing_rep
            else:
                existing = deduped_active[cname]
                if (ing_rep.strength and ing_rep.strength.numeric_value is not None) and (
                    not existing.strength or existing.strength.numeric_value is None
                ):
                    deduped_active[cname] = ing_rep
        active_ingredients = list(deduped_active.values())

        if not active_ingredients:
            query_label = fallback_unmatched_query or fallback_product_name
            uncertainties.append(f"No clinical monograph or active salt matched for query '{query_label}'.")

        if matched_product:
            product_id = matched_product.id
            detected_name = matched_product.brand_name
            manufacturer = matched_product.manufacturer
            dosage_form = matched_product.dosage_form or "Tablet"
            is_verified = True

            stmt_prod_claims = (
                select(ClinicalInformation)
                .where(
                    ClinicalInformation.subject_type == "product",
                    ClinicalInformation.subject_id == matched_product.id,
                )
                .options(selectinload(ClinicalInformation.source))
            )
            res_prod_claims = await self.session.execute(stmt_prod_claims)
            for pcl in res_prod_claims.scalars().all():
                if pcl.category == "contraindication":
                    contraindications_set.add(pcl.claim_text)
                elif pcl.category == "purpose":
                    indications_set.add(pcl.claim_text)
                elif pcl.category == "adverse_effect":
                    adverse_effects_set.add(pcl.claim_text)
                elif pcl.category == "precaution":
                    warnings_set.add(pcl.claim_text)
                if pcl.source:
                    evidence_sources.append(
                        EvidenceSourceSchema(
                            name=pcl.source.source_name,
                            url=pcl.source.source_url,
                            source_id=pcl.source.id,
                            jurisdiction=pcl.source.jurisdiction,
                        )
                    )
        else:
            product_id = None
            detected_name = fallback_product_name
            manufacturer = fallback_manufacturer
            dosage_form = fallback_dosage_form
            is_verified = bool(active_ingredients)

        regulatory_schedule = _resolve_regulatory_schedule(
            extracted_regulatory_schedule,
            active_ingredients,
        )

        if extracted_is_expired is True:
            expired_warning = (
                f"EXPIRED MEDICATION WARNING: Detected expiry date ({extracted_expiry_date or 'on strip'}) "
                "appears to be in the past; verify the physical packaging before consumption."
            )
            if expired_warning not in uncertainties:
                uncertainties.append(expired_warning)

        product_report = ProductReport(
            id=product_id,
            detected_name=detected_name,
            dosage_form=dosage_form,
            manufacturer=manufacturer,
            is_verified=is_verified,
            batch_number=extracted_batch_number,
            expiry_date=extracted_expiry_date,
            regulatory_schedule=regulatory_schedule,
            is_expired=extracted_is_expired,
        )

        purpose_summary = (
            " | ".join(sorted(indications_set))
            if indications_set
            else "Symptomatic relief and therapeutic treatment as directed by physician."
        )
        safety_profile = SafetyProfile(
            purpose_summary=purpose_summary,
            precautions=sorted(list(warnings_set)) if warnings_set else ["Use only as directed by a healthcare professional."],
            contraindications=sorted(list(contraindications_set)) if contraindications_set else ["Hypersensitivity to active ingredients."],
            adverse_effects=sorted(list(adverse_effects_set)) if adverse_effects_set else ["Consult physician if adverse symptoms persist."],
        )

        unique_sources: List[EvidenceSourceSchema] = []
        seen_keys = set()
        for src in evidence_sources:
            dedup_key = src.source_id or src.url
            if dedup_key not in seen_keys:
                seen_keys.add(dedup_key)
                unique_sources.append(src)

        total_claims = (
            len(contraindications_set) + len(indications_set) + len(warnings_set) + len(adverse_effects_set)
        )
        claims_with_source = min(total_claims, len(evidence_sources))

        return {
            "active_ingredients": active_ingredients,
            "product_report": product_report,
            "safety_profile": safety_profile,
            "unique_sources": unique_sources,
            "primary_norm": primary_norm,
            "total_claims": total_claims,
            "claims_with_source": claims_with_source,
            "batch_number": extracted_batch_number,
            "expiry_date": extracted_expiry_date,
            "regulatory_schedule": regulatory_schedule,
            "is_expired": extracted_is_expired,
        }

    async def reverify_analysis(
        self,
        record: Analysis,
        payload: AnalysisConfirmRequest,
    ) -> AnalysisResponse:
        """Re-grounds user-confirmed salts & strengths and transactionally updates the stored analysis."""
        if not record.report_json:
            raise ValueError(f"Analysis {record.id} does not have a persisted report to reverify.")

        existing_report = AnalysisResponse.model_validate_json(record.report_json)
        await self._ensure_db_aliases_loaded()

        product_ingredients_data: List[Dict[str, Any]] = []
        for item in payload.ingredients:
            clean_name = item.canonical_name.strip()
            if not clean_name:
                continue
            strength_dict = None
            if item.strength_numeric is not None:
                val = float(item.strength_numeric)
                unit = (item.strength_unit or "mg").strip() or "mg"
                basis = (item.basis or "per tablet").strip() or "per tablet"
                val_str = str(int(val)) if val.is_integer() else str(val)
                strength_dict = {
                    "raw_text": f"{val_str} {unit}",
                    "numeric_value": val,
                    "unit": unit,
                    "basis": basis,
                }
            product_ingredients_data.append(
                {
                    "raw_ingredient": clean_name,
                    "canonical_name": clean_name,
                    "strength": strength_dict,
                }
            )

        matched_product: Optional[Product] = None
        fallback_product_name = (
            payload.product_name.strip()
            if payload.product_name and payload.product_name.strip()
            else existing_report.product.detected_name
        )

        if payload.product_name and payload.product_name.strip():
            query_brand = payload.product_name.strip()
            prod_repo = ProductRepository(self.session)
            search_tokens = self._extract_search_tokens(query_brand)
            if query_brand not in search_tokens:
                search_tokens.insert(0, query_brand)
            candidates = await prod_repo.find_matching_candidates(tokens=search_tokens, limit=15)
            q_lower = query_brand.lower()
            q_alnum = re.sub(r"[^a-z0-9]", "", q_lower)
            for cand in candidates:
                c_lower = cand.brand_name.lower()
                c_alnum = re.sub(r"[^a-z0-9]", "", c_lower)
                if (
                    c_lower == q_lower
                    or c_lower in q_lower
                    or (len(q_lower) >= 3 and q_lower in c_lower)
                    or (len(c_alnum) >= 3 and c_alnum in q_alnum)
                ):
                    matched_product = cand
                    break
        elif existing_report.product.id:
            matched_product = await self.session.get(Product, existing_report.product.id)

        uncertainties: List[str] = []
        per_scan_external_cache: Dict[str, Any] = {}
        grounded = await self._ground_ingredients_and_product(
            product_ingredients_data=product_ingredients_data,
            matched_product=matched_product,
            fallback_product_name=fallback_product_name,
            uncertainties=uncertainties,
            per_scan_external_cache=per_scan_external_cache,
            extracted_batch_number=existing_report.batch_number or existing_report.product.batch_number,
            extracted_expiry_date=existing_report.expiry_date or existing_report.product.expiry_date,
            extracted_regulatory_schedule=existing_report.regulatory_schedule or existing_report.product.regulatory_schedule,
            extracted_is_expired=existing_report.is_expired if existing_report.is_expired is not None else existing_report.product.is_expired,
            fallback_dosage_form=existing_report.product.dosage_form,
            fallback_manufacturer=existing_report.product.manufacturer,
        )

        active_ingredients = grounded["active_ingredients"]
        primary_norm = grounded["primary_norm"]

        scoring_input = ScoringInput()
        scoring_input.ocr_word_count = max(1, len(product_ingredients_data) * 2)
        scoring_input.ocr_engine_reported_score = existing_report.confidence.ocr_quality
        scoring_input.image_quality_flag = existing_report.confidence.ocr_quality >= 0.5
        scoring_input.ingredients_detected = len(active_ingredients)
        scoring_input.ingredients_with_strength = sum(
            1 for i in active_ingredients if i.strength and i.strength.numeric_value is not None
        )
        scoring_input.composition_header_found = True
        scoring_input.identity_match_method = (
            primary_norm.match_type
            if primary_norm
            else ("exact_alias" if matched_product else "none")
        )
        scoring_input.identity_match_score = (
            primary_norm.confidence if primary_norm else (1.0 if matched_product else 0.0)
        )
        scoring_input.total_claims = grounded["total_claims"]
        scoring_input.claims_with_source = grounded["claims_with_source"]

        confidence_ratings = compute_confidence(scoring_input)
        confidence_ratings.ocr_quality = existing_report.confidence.ocr_quality
        verification_state = determine_verification_state(confidence_ratings)

        updated_report = AnalysisResponse(
            analysis_id=record.id,
            status=verification_state,
            processing_time_ms=existing_report.processing_time_ms,
            confidence=confidence_ratings,
            product=grounded["product_report"],
            active_ingredients=active_ingredients,
            inactive_ingredients=existing_report.inactive_ingredients,
            safety_profile=grounded["safety_profile"],
            uncertainties=uncertainties,
            audit_hash=existing_report.audit_hash,
            ocr_metadata=existing_report.ocr_metadata,
            sources=grounded["unique_sources"],
            batch_number=grounded["batch_number"],
            expiry_date=grounded["expiry_date"],
            regulatory_schedule=grounded["regulatory_schedule"],
            is_expired=grounded["is_expired"],
        )

        record.status = verification_state.value
        record.confidence_aggregate = confidence_ratings.identity_confidence
        record.report_json = updated_report.model_dump_json()
        await self.session.commit()
        return updated_report
