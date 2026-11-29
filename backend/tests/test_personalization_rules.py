"""Tests for deterministic pharmacopeial allergy cross-reactivity and condition safety rules."""

from app.schemas.personalization import PersonalizeRequest
from app.services.personalization_service import PersonalizationService


def test_penicillin_class_cross_reactivity():
    """Documented Penicillin allergy must trigger contraindication on Amoxicillin."""
    service = PersonalizationService()
    req = PersonalizeRequest(
        product_name="Augmentin 625 Duo",
        active_ingredients=["Amoxicillin", "Clavulanic Acid"],
        user_allergies=["Penicillin"],
    )
    res = service.personalize(req)
    assert res.overall_safety_rating == "contraindicated"
    assert len(res.allergy_matches) == 1
    assert res.allergy_matches[0].severity == "high"
    assert "beta-lactam" in res.allergy_matches[0].explanation.lower()


def test_paracetamol_not_flagged_as_nsaid():
    """Paracetamol alone must not trigger an NSAID class allergy false positive."""
    service = PersonalizationService()
    req = PersonalizeRequest(
        product_name="Dolo 650",
        active_ingredients=["Paracetamol"],
        user_allergies=["NSAIDs"],
    )
    res = service.personalize(req)
    assert res.overall_safety_rating == "safe"
    assert res.allergy_matches[0].severity == "none"


def test_arb_pregnancy_boxed_warning_offline():
    """Telmisartan / ARBs must be flagged contraindicated in Pregnancy offline."""
    service = PersonalizationService()
    req = PersonalizeRequest(
        product_name="Telma 40",
        active_ingredients=["Telmisartan"],
        user_conditions=["Pregnancy"],
    )
    res = service.personalize(req)
    assert res.overall_safety_rating == "contraindicated"
    assert res.condition_matches[0].compatibility == "contraindicated"
    assert "fetal" in res.condition_matches[0].clinical_note.lower()


def test_metformin_renal_and_paracetamol_liver_offline():
    """Metformin with CKD and Paracetamol with Liver Impairment must elevate risk offline."""
    service = PersonalizationService()
    met_res = service.personalize(
        PersonalizeRequest(
            product_name="Glycomet 500",
            active_ingredients=["Metformin"],
            user_conditions=["Chronic Kidney Disease"],
        )
    )
    assert met_res.overall_safety_rating in ("high_risk", "contraindicated")
    assert "lactic acidosis" in met_res.condition_matches[0].clinical_note.lower()

    para_res = service.personalize(
        PersonalizeRequest(
            product_name="Dolo 650",
            active_ingredients=["Paracetamol"],
            user_conditions=["Liver Impairment"],
        )
    )
    assert para_res.overall_safety_rating == "high_risk"
    assert "2,000 mg" in para_res.condition_matches[0].clinical_note


def test_sulfa_cross_reactivity_and_fluoroquinolone_caution_offline():
    """Sulfa allergies must flag Glimepiride and fluoroquinolones must contraindicate myasthenia offline."""
    service = PersonalizationService()

    sulfa_res = service.personalize(
        PersonalizeRequest(
            product_name="Glycomet-GP 1",
            active_ingredients=["Glimepiride", "Metformin"],
            user_allergies=["Sulfa"],
        )
    )
    assert sulfa_res.overall_safety_rating == "high_risk"
    assert sulfa_res.allergy_matches[0].severity == "high"
    assert "sulfonamide" in sulfa_res.allergy_matches[0].explanation.lower()

    fq_res = service.personalize(
        PersonalizeRequest(
            product_name="Ciplox 500",
            active_ingredients=["Ciprofloxacin"],
            user_conditions=["Myasthenia Gravis"],
        )
    )
    assert fq_res.overall_safety_rating == "contraindicated"
    assert fq_res.condition_matches[0].compatibility == "contraindicated"


def test_metformin_ckd_strictly_contraindicated_and_syrup_precautions():
    """Metformin + kidney disease must return contraindicated overall; syrups must not emit tablet-crushing advice."""
    service = PersonalizationService()
    met_res = service.personalize(
        PersonalizeRequest(
            product_name="Glycomet 500",
            active_ingredients=["Metformin"],
            user_conditions=["Chronic Kidney Disease"],
        )
    )
    assert met_res.overall_safety_rating == "contraindicated"

    syrup_res = service.personalize(
        PersonalizeRequest(
            product_name="Benadryl Cough Syrup",
            active_ingredients=["Diphenhydramine"],
            dosages=["10 ml"],
        )
    )
    joined_precautions = " ".join(syrup_res.personalized_precautions).lower()
    assert "shake well" in joined_precautions
    assert "gastro-resistant coated tablets" not in joined_precautions
