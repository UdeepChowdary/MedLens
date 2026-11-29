"""Schemas for image analysis jobs, multidimensional confidence, and final reports."""

from datetime import datetime, timezone
from typing import List, Optional
from pydantic import BaseModel, Field
from .common import VerificationState
from .ocr import OCRMetadata
from .product import ProductReport, IngredientReport, SafetyProfile, EvidenceSourceSchema


class MultidimensionalConfidence(BaseModel):
    """Discrete, un-averaged confidence dimensions per Blueprint Section 08.4."""
    ocr_quality: float = Field(ge=0.0, le=1.0, description="Transcription reliability from OCR engine.")
    extraction_quality: float = Field(ge=0.0, le=1.0, description="Span detection and entity parsing calibration.")
    identity_confidence: float = Field(ge=0.0, le=1.0, description="Support for canonical INN match.")
    evidence_coverage: float = Field(ge=0.0, le=1.0, description="Ratio of claims grounded in consulted sources.")


class TextAnalysisRequest(BaseModel):
    """Payload for manual text medicine query (multimodal fallback)."""
    query: str = Field(..., min_length=2, max_length=255, description="Brand name or generic active salt.")


class AnalysisConfirmItem(BaseModel):
    """Single user-confirmed or edited active ingredient and dosage strength."""
    canonical_name: str = Field(..., min_length=2, max_length=150)
    strength_numeric: Optional[float] = Field(default=None, gt=0)
    strength_unit: str = Field(default="mg", min_length=1, max_length=32)
    basis: Optional[str] = Field(default="per tablet", max_length=64)


class AnalysisConfirmRequest(BaseModel):
    """Payload for inline salt/strength re-verification (PATCH /api/v1/analyses/{id}/confirm)."""
    ingredients: List[AnalysisConfirmItem] = Field(..., min_length=1, max_length=10)
    product_name: Optional[str] = Field(default=None, max_length=255)


class AnalysisCreateResponse(BaseModel):
    """Initial response returned upon image ingestion."""
    analysis_id: str = Field(description="Unique UUID tracking this analysis.")
    status: str = Field(default="received", description="Initial job lifecycle state.")
    stage: str = Field(default="received", description="Pipeline stage name.")
    progress_pct: int = Field(default=0, ge=0, le=100, description="Completion percentage.")
    created_at: str = Field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat(),
        description="ISO-8601 creation timestamp."
    )


class AnalysisStatusResponse(BaseModel):
    """Lightweight status payload for async scan polling and SSE progress tracking."""
    analysis_id: str = Field(description="Unique UUID tracking this analysis.")
    status: str = Field(description="Overall verification or job status.")
    stage: str = Field(description="Current pipeline stage (received, preprocessing, ocr, grounding, completed, failed).")
    progress_pct: int = Field(ge=0, le=100, description="Progress percentage (0-100).")
    message: str = Field(description="Human-readable progress description.")
    error_detail: Optional[str] = Field(default=None, description="Error summary if stage failed.")


class AnalysisResponse(BaseModel):
    """Complete structured verification report."""
    analysis_id: str = Field(description="Unique UUID identifier.")
    status: VerificationState = Field(description="Explicit four-state verification result.")
    processing_time_ms: int = Field(ge=0, description="Total pipeline execution duration in milliseconds.")
    confidence: MultidimensionalConfidence = Field(description="Multidimensional confidence ratings.")
    product: ProductReport = Field(description="Top-level product identification.")
    active_ingredients: List[IngredientReport] = Field(default_factory=list, description="Active therapeutic agents.")
    inactive_ingredients: List[IngredientReport] = Field(default_factory=list, description="Inactive excipients and binders.")
    safety_profile: SafetyProfile = Field(description="Verified safety and contraindication indicators.")
    uncertainties: List[str] = Field(default_factory=list, description="Explicitly noted gaps, conflicts, or unread tokens.")
    audit_hash: str = Field(description="SHA-256 fingerprint of the image and pipeline execution.")
    ocr_metadata: Optional[OCRMetadata] = Field(
        default=None,
        description="Detailed provenance of the OCR engine execution and fallback status."
    )
    batch_number: Optional[str] = Field(default=None, description="Extracted packaging batch/lot identifier.")
    expiry_date: Optional[str] = Field(default=None, description="Extracted packaging expiry date string.")
    regulatory_schedule: Optional[str] = Field(default=None, description="Regulatory schedule classification (e.g. Schedule H, H1).")
    is_expired: Optional[bool] = Field(default=None, description="True only when expiry date is unambiguously parsed in the past.")
    sources: List[EvidenceSourceSchema] = Field(default_factory=list, description="All evidence sources consulted.")
    limitations: List[str] = Field(
        default_factory=lambda: [
            "MedLens provides informational packaging analysis only.",
            "This report is not a medical diagnosis, clinical advice, or prescription.",
            "Always consult a licensed physician or pharmacist for medical decisions."
        ],
        description="Mandatory legal and clinical scope limitations."
    )


class AnalysisSummary(BaseModel):
    """Compact summary of a historical packaging scan for dashboard listing."""
    analysis_id: str = Field(description="Unique UUID tracking this analysis.")
    status: str = Field(description="Verification outcome or lifecycle state.")
    image_sha256: str = Field(description="SHA-256 image fingerprint.")
    detected_name: str = Field(description="Primary brand or generic medicine name.")
    dosage_form: str = Field(default="Tablet", description="Pharmaceutical formulation.")
    active_ingredients: List[str] = Field(default_factory=list, description="List of active canonical chemical salts.")
    confidence_score: float = Field(ge=0.0, le=1.0, description="Aggregated confidence score.")
    created_at: str = Field(description="ISO-8601 creation timestamp.")
    processing_time_ms: int = Field(ge=0, description="Execution duration in milliseconds.")

