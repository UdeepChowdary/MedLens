"""Tests for deterministic rule-based ingredient extractor."""

from app.services.extraction.rule_baseline import RuleBasedExtractor
from app.schemas.common import VerificationState


def test_standard_composition_extraction():
    extractor = RuleBasedExtractor()
    text = "Each film-coated tablet contains: Paracetamol IP 500 mg"
    res = extractor.extract(text)

    assert res.verification_status == VerificationState.VERIFIED
    assert res.composition_header_found is True
    assert res.dosage_form == "Film-coated Tablet"
    assert len(res.ingredients) == 1
    assert res.ingredients[0]["canonical_name"] == "Paracetamol"
    assert res.ingredients[0]["strength"]["numeric_value"] == 500.0
    assert res.ingredients[0]["strength"]["unit"] == "mg"


def test_multi_ingredient_extraction():
    extractor = RuleBasedExtractor()
    text = "Each uncoated tablet contains: Ibuprofen 400 mg Paracetamol 325 mg"
    res = extractor.extract(text)

    assert len(res.ingredients) == 2
    names = {ing["canonical_name"] for ing in res.ingredients}
    assert "Ibuprofen" in names
    assert "Paracetamol" in names


def test_no_composition_header_yields_partially_verified():
    extractor = RuleBasedExtractor()
    text = "Paracetamol 500 mg"
    res = extractor.extract(text)

    assert res.verification_status == VerificationState.PARTIALLY_VERIFIED
    assert res.composition_header_found is False
    assert len(res.ingredients) == 1


def test_unrecognized_ingredient_needs_confirmation():
    extractor = RuleBasedExtractor()
    text = "Each tablet contains: UnknownChemical 10 mg"
    res = extractor.extract(text)

    assert res.verification_status == VerificationState.NEEDS_CONFIRMATION
    assert len(res.ingredients) == 0
    assert res.abstention_reason is not None


def test_empty_text_abstains():
    extractor = RuleBasedExtractor()
    res = extractor.extract("")

    assert res.verification_status == VerificationState.UNABLE_TO_VERIFY
    assert res.abstention_reason is not None




def test_indian_strip_metadata_and_no_weight_misparse() -> None:
    """Verifies Indian strip batch, expiry, Schedule H1 extraction without misparsing 10G as strength."""
    from app.services.extraction.rule_baseline import RuleBasedExtractor

    extractor = RuleBasedExtractor()
    sample_text = (
        "DOLO-650 IP\n"
        "Paracetamol 650 mg\n"
        "B.No. AB1234\n"
        "MFG 05/2025 EXP 04/2027\n"
        "SCHEDULE H1 PRESCRIPTION DRUG\n"
        "Net Wt 10G"
    )
    result = extractor.extract(sample_text)
    assert result.batch_number == "AB1234"
    assert result.expiry_date is not None and "04/2027" in result.expiry_date
    assert result.regulatory_schedule == "Schedule H1"
    assert result.is_expired is False

    # 10G in Net Wt must NOT appear as an extracted active strength
    for ing in result.ingredients:
        st = ing.get("strength") or {}
        if st.get("numeric_value") == 10.0:
            assert (st.get("unit") or "").lower() not in ("g", "gm", "mg")

    expired_res = extractor.extract("Paracetamol 500 mg\nB.No. XY99\nEXP 01/2020")
    assert expired_res.is_expired is True
