"""Deterministic rule-based medicine ingredient extraction baseline per Blueprint Section 6.3."""

from datetime import datetime, timezone
from difflib import SequenceMatcher
import re
from typing import Any, Dict, List, Optional, Tuple
from pydantic import BaseModel, Field

from app.schemas.common import VerificationState

try:
    from rapidfuzz import fuzz
    RAPIDFUZZ_AVAILABLE = True
except ImportError:
    RAPIDFUZZ_AVAILABLE = False


class ParsedStrength(BaseModel):
    """Normalized strength magnitude and unit."""
    raw_text: str
    numeric_value: float
    unit: str
    basis: Optional[str] = None


class ExtractedCandidate(BaseModel):
    """Identified entity token from rule-based sequence labeling."""
    label: str  # INGREDIENT, STRENGTH, SALT_FORM, DOSAGE_FORM, etc.
    raw_text: str
    normalized_value: Optional[str] = None
    start_char: int
    end_char: int
    confidence: float = 1.0


class RuleExtractionResult(BaseModel):
    """Structured extraction outcome from rule-based baseline."""
    verification_status: VerificationState
    composition_header_found: bool
    composition_header_text: Optional[str] = None
    dosage_form: Optional[str] = None
    strength_basis: Optional[str] = None
    ingredients: List[Dict[str, Any]] = Field(default_factory=list)
    extracted_entities: List[ExtractedCandidate] = Field(default_factory=list)
    raw_text: str
    abstention_reason: Optional[str] = None
    batch_number: Optional[str] = None
    expiry_date: Optional[str] = None
    regulatory_schedule: Optional[str] = None
    is_expired: Optional[bool] = None


# Curated baseline active ingredient dictionary and verified synonym mappings
KNOWN_INGREDIENTS = {
    "paracetamol": "Paracetamol",
    "acetaminophen": "Paracetamol",
    "apap": "Paracetamol",
    "ibuprofen": "Ibuprofen",
    "amoxicillin": "Amoxicillin",
    "clavulanic acid": "Clavulanic Acid",
    "potassium clavulanate": "Clavulanic Acid",
    "clavulanate": "Clavulanic Acid",
    "cetirizine": "Cetirizine",
    "azithromycin": "Azithromycin",
    "metformin": "Metformin",
    "atorvastatin": "Atorvastatin",
    "omeprazole": "Omeprazole",
    "pantoprazole": "Pantoprazole",
    "montelukast": "Montelukast",
    "losartan": "Losartan",
    "amlodipine": "Amlodipine",
    "aspirin": "Aspirin",
    "domperidone": "Domperidone",
    "diphenhydramine": "Diphenhydramine",
    "ammonium chloride": "Ammonium Chloride",
    "sodium citrate": "Sodium Citrate",
    "fexofenadine": "Fexofenadine",
    "dextromethorphan": "Dextromethorphan",
    "phenylephrine": "Phenylephrine",
    "chlorpheniramine": "Chlorpheniramine",
    "metoprolol": "Metoprolol",
    "ciprofloxacin": "Ciprofloxacin",
    "clopidogrel": "Clopidogrel",
    "fluconazole": "Fluconazole",
    "glimepiride": "Glimepiride",
    "mefenamic acid": "Mefenamic Acid",
    "dicyclomine": "Dicyclomine",
    "ofloxacin": "Ofloxacin",
    "ornidazole": "Ornidazole",
    "telmisartan": "Telmisartan",
    "levothyroxine": "Levothyroxine",
    "thyroxine": "Levothyroxine",
    "thyroxine sodium": "Levothyroxine",
    "diclofenac": "Diclofenac",
    "aceclofenac": "Aceclofenac",
    "serratiopeptidase": "Serratiopeptidase",
}

SALT_TERMS = {
    "hydrochloride": "Hydrochloride",
    "hcl": "Hydrochloride",
    "trihydrate": "Trihydrate",
    "potassium": "Potassium Salt",
    "sodium": "Sodium Salt",
    "maleate": "Maleate",
    "phosphate": "Phosphate",
    "succinate": "Succinate",
    "ip": "Indian Pharmacopoeia",
    "bp": "British Pharmacopoeia",
    "usp": "United States Pharmacopeia",
}

DOSAGE_FORMS = {
    "film-coated tablet": "Film-coated Tablet",
    "uncoated tablet": "Uncoated Tablet",
    "tablet": "Tablet",
    "tablets": "Tablet",
    "capsule": "Capsule",
    "capsules": "Capsule",
    "syrup": "Syrup",
    "suspension": "Suspension",
    "injection": "Injection",
    "ointment": "Ointment",
    "cream": "Cream",
    "gel": "Gel",
    "drops": "Drops",
}

HEADER_PATTERNS = [
    re.compile(r"(each\s+(?:film[- ]coated\s+|uncoated\s+)?(?:tablet|capsule|5\s*ml|ml)\s+contains:?)", re.IGNORECASE),
    re.compile(r"(composition\s*:)", re.IGNORECASE),
    re.compile(r"(active\s+ingredients?\s*:)", re.IGNORECASE),
]

STRENGTH_REGEX = re.compile(
    r"\b(\d+(?:\.\d+)?)\s*(mg|mcg|ug|g|ml|% w/v|% w/w|iu)\b", re.IGNORECASE
)

BATCH_REGEX = re.compile(
    r"\b(?:B\.?\s*No\.?|Batch\s*(?:No\.?)?|Lot\s*(?:No\.?)?)\s*[:.\-\s]*([A-Z0-9][A-Z0-9\-\/]{2,20})\b",
    re.IGNORECASE,
)

EXPIRY_REGEX = re.compile(
    r"\b(?:EXP(?:IRY)?(?:\s*DATE)?|USE\s*BEFORE)\s*[:.\-\s]*"
    r"((?:0?[1-9]|1[0-2])\s*[\/\-\.]\s*(?:20\d{2}|\d{2})|"
    r"(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|SEPT|OCT|NOV|DEC)[A-Z]*[\s\-\/]*(?:20\d{2}|\d{2}))\b",
    re.IGNORECASE,
)

SCHEDULE_REGEX = re.compile(
    r"\bSCHEDULE[\s\-]*(H1|H|X|G)\b",
    re.IGNORECASE,
)

_MONTH_MAP = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "sept": 9, "oct": 10, "nov": 11, "dec": 12,
}


def _check_is_expired(expiry_str: Optional[str]) -> Optional[bool]:
    """Conservatively checks if an extracted expiry string is strictly before the current month."""
    if not expiry_str:
        return None
    clean = expiry_str.strip().lower()
    num_match = re.match(r"^(0?[1-9]|1[0-2])\s*[\/\-\.]\s*(20\d{2}|\d{2})$", clean)
    month: Optional[int] = None
    year: Optional[int] = None
    if num_match:
        month = int(num_match.group(1))
        yr_raw = num_match.group(2)
        year = int(yr_raw) if len(yr_raw) == 4 else (2000 + int(yr_raw))
    else:
        txt_match = re.match(r"^([a-z]{3,9})[\s\-\/]*(20\d{2}|\d{2})$", clean)
        if txt_match:
            month = _MONTH_MAP.get(txt_match.group(1)[:4]) or _MONTH_MAP.get(txt_match.group(1)[:3])
            yr_raw = txt_match.group(2)
            year = int(yr_raw) if len(yr_raw) == 4 else (2000 + int(yr_raw))

    if month is None or year is None or not (1 <= month <= 12):
        return None
    now = datetime.now(timezone.utc)
    return (year, month) < (now.year, now.month)


_NOISE_RESCUE_STOPWORDS = {
    "tablet", "tablets", "capsule", "capsules", "syrup", "suspension", "injection",
    "ointment", "cream", "drops", "each", "contains", "film", "coated", "uncoated",
    "excipients", "colour", "color", "dosage", "physician", "directed", "store",
    "protected", "light", "moisture", "keep", "children", "schedule", "prescription",
    "warning", "batch", "expiry", "manufactured", "india", "pharma", "laboratories",
}


class RuleBasedExtractor:
    """Deterministic, rule-based ingredient and entity extractor."""

    def __init__(
        self,
        custom_ingredients: Optional[Dict[str, str]] = None,
        alias_map: Optional[Dict[str, Tuple[str, str]]] = None,
    ):
        merged = dict(KNOWN_INGREDIENTS)
        if alias_map:
            for alias_key, val in alias_map.items():
                canonical = val[0] if isinstance(val, (tuple, list)) else str(val)
                if alias_key and canonical:
                    merged[alias_key.lower().strip()] = canonical
        if custom_ingredients:
            merged.update(custom_ingredients)
        self.ingredients_dict = merged

    @staticmethod
    def _clean_ocr_glyph_noise(token: str) -> str:
        """Normalizes common OCR digit/glyph substitutions only for fuzzy rescue comparison."""
        low = token.lower()
        low = low.replace("0", "o").replace("1", "l").replace("5", "s")
        low = re.sub(r"[^a-z\s\-]", "", low)
        return re.sub(r"\s+", " ", low).strip()

    @staticmethod
    def _similarity(a: str, b: str) -> float:
        if RAPIDFUZZ_AVAILABLE:
            return float(fuzz.token_sort_ratio(a, b)) / 100.0
        return SequenceMatcher(None, a, b).ratio()

    def rescue_noisy_tokens(
        self,
        clean_text: str,
        occupied_spans: set,
        strength_matches: List[Tuple[str, float, str, int, int]],
    ) -> List[Tuple[str, str, int, int, float]]:
        """Rescues OCR-corrupted ingredient tokens (e.g. Paracetam0l) using RapidFuzz against known INNs."""
        rescued: List[Tuple[str, str, int, int, float]] = []
        # Candidate tokens: length >= 6, mostly alphabetic (allow single OCR digit like 0/1/5 inside)
        token_pattern = re.compile(r"\b([A-Za-z][A-Za-z015\-]{4,30}[A-Za-z015])\b")
        dict_keys = [k for k in self.ingredients_dict.keys() if len(k) >= 5]

        for m in token_pattern.finditer(clean_text):
            start, end = m.start(), m.end()
            if set(range(start, end)) & occupied_spans:
                continue
            raw_tok = m.group(1)
            cleaned = self._clean_ocr_glyph_noise(raw_tok)
            if len(cleaned) < 5 or cleaned in _NOISE_RESCUE_STOPWORDS or cleaned in SALT_TERMS:
                continue

            # Prefer tokens near a strength or containing enough signal (>= 7 chars)
            near_strength = any(0 <= (s_start - end) <= 100 for _, _, _, s_start, _ in strength_matches)
            if not near_strength and len(cleaned) < 7:
                continue

            best_key = None
            best_score = 0.0
            for key in dict_keys:
                if abs(len(key) - len(cleaned)) > 4:
                    continue
                score = self._similarity(cleaned, key)
                if score > best_score:
                    best_score = score
                    best_key = key

            if best_key and best_score >= 0.84:
                canonical = self.ingredients_dict[best_key]
                rescued.append((raw_tok, canonical, start, end, round(best_score, 3)))
                occupied_spans.update(range(start, end))

        return rescued

    def extract(self, text: str) -> RuleExtractionResult:
        """Extracts structured entities, compositions, and strengths from label transcription."""
        if not text or not text.strip():
            return RuleExtractionResult(
                verification_status=VerificationState.UNABLE_TO_VERIFY,
                composition_header_found=False,
                raw_text="",
                abstention_reason="Input text is empty or illegible.",
            )

        extracted_entities: List[ExtractedCandidate] = []
        clean_text = text.strip()

        # 1. Detect Composition Header
        header_text = None
        strength_basis = None
        for pattern in HEADER_PATTERNS:
            match = pattern.search(clean_text)
            if match:
                header_text = match.group(1)
                extracted_entities.append(
                    ExtractedCandidate(
                        label="COMPOSITION_HEADER",
                        raw_text=header_text,
                        start_char=match.start(),
                        end_char=match.end(),
                        confidence=0.98,
                    )
                )
                # Derive strength basis from header if present
                lower_hdr = header_text.lower()
                if "tablet" in lower_hdr:
                    strength_basis = "per tablet"
                elif "capsule" in lower_hdr:
                    strength_basis = "per capsule"
                elif "5 ml" in lower_hdr or "5ml" in lower_hdr:
                    strength_basis = "per 5 mL"
                elif "ml" in lower_hdr:
                    strength_basis = "per mL"
                break

        # 2. Detect Dosage Form
        dosage_form = None
        for form_str, form_norm in DOSAGE_FORMS.items():
            pattern = re.compile(rf"\b({re.escape(form_str)})\b", re.IGNORECASE)
            match = pattern.search(clean_text)
            if match:
                dosage_form = form_norm
                extracted_entities.append(
                    ExtractedCandidate(
                        label="DOSAGE_FORM",
                        raw_text=match.group(1),
                        normalized_value=form_norm,
                        start_char=match.start(),
                        end_char=match.end(),
                        confidence=0.95,
                    )
                )
                break

        # 3. Detect Ingredients & Strengths
        ingredient_matches: List[Tuple[str, str, int, int]] = []
        # Sort keys by length descending to match multi-word phrases first
        for key in sorted(self.ingredients_dict.keys(), key=len, reverse=True):
            pattern = re.compile(rf"\b({re.escape(key)})\b", re.IGNORECASE)
            for m in pattern.finditer(clean_text):
                canonical = self.ingredients_dict[key]
                ingredient_matches.append((m.group(1), canonical, m.start(), m.end()))

        # Deduplicate overlapping ingredient matches
        deduped_ingredients = []
        occupied_spans = set()
        for raw, canonical, start, end in sorted(ingredient_matches, key=lambda x: (x[2], -(x[3] - x[2]))):
            span_indices = set(range(start, end))
            if not (span_indices & occupied_spans):
                deduped_ingredients.append((raw, canonical, start, end))
                occupied_spans.update(span_indices)
                extracted_entities.append(
                    ExtractedCandidate(
                        label="INGREDIENT",
                        raw_text=raw,
                        normalized_value=canonical,
                        start_char=start,
                        end_char=end,
                        confidence=0.96,
                    )
                )

        # 3b. Detect Batch/Lot, Expiry Date, and Regulatory Schedule metadata
        metadata_spans: List[Tuple[int, int]] = []
        batch_number: Optional[str] = None
        batch_match = BATCH_REGEX.search(clean_text)
        if batch_match:
            candidate_batch = batch_match.group(1).strip()
            if candidate_batch.upper() not in {"MFG", "EXP", "DATE"}:
                batch_number = candidate_batch
                metadata_spans.append((batch_match.start(), batch_match.end()))
                extracted_entities.append(
                    ExtractedCandidate(
                        label="BATCH_NUMBER",
                        raw_text=batch_match.group(0),
                        normalized_value=batch_number,
                        start_char=batch_match.start(),
                        end_char=batch_match.end(),
                        confidence=0.92,
                    )
                )

        expiry_date: Optional[str] = None
        exp_match = EXPIRY_REGEX.search(clean_text)
        if exp_match:
            expiry_date = re.sub(r"\s+", " ", exp_match.group(1).strip())
            metadata_spans.append((exp_match.start(), exp_match.end()))
            extracted_entities.append(
                ExtractedCandidate(
                    label="EXPIRY_DATE",
                    raw_text=exp_match.group(0),
                    normalized_value=expiry_date,
                    start_char=exp_match.start(),
                    end_char=exp_match.end(),
                    confidence=0.92,
                )
            )
        is_expired = _check_is_expired(expiry_date)

        regulatory_schedule: Optional[str] = None
        sched_match = SCHEDULE_REGEX.search(clean_text)
        if sched_match:
            regulatory_schedule = f"Schedule {sched_match.group(1).upper()}"
            metadata_spans.append((sched_match.start(), sched_match.end()))
            extracted_entities.append(
                ExtractedCandidate(
                    label="REGULATORY_SCHEDULE",
                    raw_text=sched_match.group(0),
                    normalized_value=regulatory_schedule,
                    start_char=sched_match.start(),
                    end_char=sched_match.end(),
                    confidence=0.95,
                )
            )

        # 4. Detect Strengths (excluding spans inside Batch/Expiry metadata so lot codes like 10G aren't misparsed)
        strength_matches: List[Tuple[str, float, str, int, int]] = []
        for m in STRENGTH_REGEX.finditer(clean_text):
            if any(not (m.end() <= s0 or m.start() >= s1) for s0, s1 in metadata_spans):
                continue
            raw_str = m.group(0)
            val = float(m.group(1))
            unit = m.group(2).lower()
            strength_matches.append((raw_str, val, unit, m.start(), m.end()))
            extracted_entities.append(
                ExtractedCandidate(
                    label="STRENGTH",
                    raw_text=raw_str,
                    normalized_value=f"{val:g} {unit}",
                    start_char=m.start(),
                    end_char=m.end(),
                    confidence=0.98,
                )
            )

        # 4b. Rescue OCR-corrupted ingredient tokens near strengths / long tokens via fuzzy matching
        used_fuzzy_rescue = False
        for raw, canonical, start, end, score in self.rescue_noisy_tokens(
            clean_text, occupied_spans, strength_matches
        ):
            used_fuzzy_rescue = True
            deduped_ingredients.append((raw, canonical, start, end))
            extracted_entities.append(
                ExtractedCandidate(
                    label="INGREDIENT",
                    raw_text=raw,
                    normalized_value=canonical,
                    start_char=start,
                    end_char=end,
                    confidence=score,
                )
            )

        # 5. Detect Salt Forms
        for salt_key, salt_norm in SALT_TERMS.items():
            pattern = re.compile(rf"\b({re.escape(salt_key)})\b", re.IGNORECASE)
            for m in pattern.finditer(clean_text):
                extracted_entities.append(
                    ExtractedCandidate(
                        label="SALT_FORM",
                        raw_text=m.group(1),
                        normalized_value=salt_norm,
                        start_char=m.start(),
                        end_char=m.end(),
                        confidence=0.90,
                    )
                )

        # 6. Associate Ingredients with their proximate strengths
        compositions_result = []
        for raw_ing, canonical_ing, ing_start, ing_end in deduped_ingredients:
            # Find the closest strength following the ingredient within 80 characters
            best_strength = None
            min_dist = 999999
            for raw_str, val, unit, str_start, str_end in strength_matches:
                if str_start >= ing_start:
                    dist = str_start - ing_end
                    if dist < min_dist and dist < 120:
                        min_dist = dist
                        best_strength = ParsedStrength(
                            raw_text=raw_str,
                            numeric_value=val,
                            unit=unit,
                            basis=strength_basis,
                        )

            compositions_result.append(
                {
                    "raw_ingredient": raw_ing,
                    "canonical_name": canonical_ing,
                    "strength": best_strength.model_dump() if best_strength else None,
                }
            )

        # Deduplicate compositions sharing the same canonical ingredient and strength (e.g. "eq. to" clauses)
        seen_compositions = set()
        unique_compositions = []
        for comp in compositions_result:
            s_dict = comp["strength"]
            s_tuple = (s_dict["numeric_value"], s_dict["unit"]) if s_dict else None
            key = (comp["canonical_name"], s_tuple)
            if key not in seen_compositions:
                seen_compositions.add(key)
                unique_compositions.append(comp)
        compositions_result = unique_compositions

        # 7. Abstention & Verification Determination
        if not deduped_ingredients:
            return RuleExtractionResult(
                verification_status=VerificationState.NEEDS_CONFIRMATION,
                composition_header_found=bool(header_text),
                composition_header_text=header_text,
                dosage_form=dosage_form,
                strength_basis=strength_basis,
                ingredients=[],
                extracted_entities=extracted_entities,
                raw_text=clean_text,
                abstention_reason="No recognized active pharmaceutical ingredient detected in text.",
                batch_number=batch_number,
                expiry_date=expiry_date,
                regulatory_schedule=regulatory_schedule,
                is_expired=is_expired,
            )

        all_have_strengths = all(c["strength"] is not None for c in compositions_result)
        if used_fuzzy_rescue:
            # Fuzzy-rescued tokens never auto-promote to VERIFIED (Blueprint §7.2)
            status = VerificationState.PARTIALLY_VERIFIED if all_have_strengths else VerificationState.NEEDS_CONFIRMATION
        elif all_have_strengths and header_text:
            status = VerificationState.VERIFIED
        elif all_have_strengths:
            status = VerificationState.PARTIALLY_VERIFIED
        else:
            status = VerificationState.NEEDS_CONFIRMATION

        return RuleExtractionResult(
            verification_status=status,
            composition_header_found=bool(header_text),
            composition_header_text=header_text,
            dosage_form=dosage_form,
            strength_basis=strength_basis,
            ingredients=compositions_result,
            extracted_entities=extracted_entities,
            raw_text=clean_text,
            batch_number=batch_number,
            expiry_date=expiry_date,
            regulatory_schedule=regulatory_schedule,
            is_expired=is_expired,
        )
