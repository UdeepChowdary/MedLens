"""Schemas for personalized health analysis and Bring-Your-Own-Key (BYOK) Gemini intelligence."""

from typing import List, Optional, Dict, Any, Literal
from pydantic import BaseModel, Field


class AllergyMatch(BaseModel):
    """Specific allergy risk evaluation."""
    allergen: str
    severity: Literal["none", "low", "moderate", "high"] = Field(..., description="none | low | moderate | high")
    reaction_type: str = Field(..., description="e.g. IgE-mediated, cross-reactive class, direct match, excipient")
    explanation: str


class ConditionMatch(BaseModel):
    """Specific condition / chronic disease compatibility evaluation."""
    condition: str
    compatibility: Literal["beneficial", "compatible", "caution", "contraindicated"] = Field(
        ..., description="beneficial | compatible | caution | contraindicated"
    )
    clinical_note: str


class PersonalizeRequest(BaseModel):
    """Input payload for personalizing a medicine analysis."""
    analysis_id: Optional[str] = Field(None, max_length=128)
    product_name: Optional[str] = Field(None, max_length=200)
    active_ingredients: List[str] = Field(default_factory=list, max_length=30)
    dosages: List[str] = Field(default_factory=list, max_length=30)
    manufacturer: Optional[str] = Field(None, max_length=200)
    user_allergies: List[str] = Field(default_factory=list, max_length=30)
    user_conditions: List[str] = Field(default_factory=list, max_length=30)
    gemini_api_key: Optional[str] = Field(None, max_length=128, description="Optional user-provided Gemini API key (BYOK)")


class PersonalizeResponse(BaseModel):
    """Structured clinical personalization output."""
    analysis_id: Optional[str] = None
    is_ai_enhanced: bool = Field(False, description="True if generated via Gemini AI; False if rule-based monograph match")
    model_name: Optional[str] = None
    overall_safety_rating: Literal["safe", "caution", "high_risk", "contraindicated"] = Field(
        ..., description="safe | caution | high_risk | contraindicated"
    )
    executive_summary: str
    allergy_matches: List[AllergyMatch] = Field(default_factory=list)
    condition_matches: List[ConditionMatch] = Field(default_factory=list)
    personalized_precautions: List[str] = Field(default_factory=list)
    tailored_dosage_advice: Optional[str] = None
    questions_for_doctor: List[str] = Field(default_factory=list)
    disclaimer: str = (
        "MedLens Personalized Intelligence provides informational analysis only and does not substitute "
        "for professional medical diagnosis, advice, or prescription from a licensed healthcare provider."
    )


class VerifyKeyRequest(BaseModel):
    """Payload to test and validate a user-supplied Gemini API key."""
    gemini_api_key: str = Field(..., max_length=128)


class VerifyKeyResponse(BaseModel):
    """Result of Gemini API key validation."""
    valid: bool
    message: str
    model_tested: Optional[str] = None


class ChatStreamRequest(BaseModel):
    """Input payload for streaming clinical AI consultation chat (Kalvium: Streaming responses)."""
    product_name: str = Field(..., max_length=200, description="Name of the medicine or active salt being discussed")
    active_ingredients: List[str] = Field(default_factory=list, max_length=30, description="List of confirmed active ingredients")
    dosages: List[str] = Field(default_factory=list, max_length=30, description="Dosages of active ingredients")
    user_question: str = Field(..., min_length=2, max_length=500, description="Patient question regarding medication")
    user_allergies: List[str] = Field(default_factory=list, max_length=30, description="Patient's documented drug allergies")
    user_conditions: List[str] = Field(default_factory=list, max_length=30, description="Patient's chronic medical conditions")
    gemini_api_key: Optional[str] = Field(None, max_length=128, description="Optional user-provided Gemini API key (BYOK)")


class ToolCallTrace(BaseModel):
    """Record of an autonomous tool execution by the AI agent (Kalvium: Week 3 Tool Use)."""
    tool_name: str = Field(..., description="Name of the Python tool function invoked")
    tool_args: Dict[str, Any] = Field(default_factory=dict, description="Arguments passed to the tool")
    tool_result: Dict[str, Any] = Field(default_factory=dict, description="Structured result returned by the database tool")


class AgentQueryRequest(BaseModel):
    """Request payload for the Function Calling Clinical AI Agent."""
    user_query: str = Field(..., min_length=2, max_length=1000, description="Medical query or combination inquiry")
    current_product: Optional[str] = Field(None, max_length=200, description="Optional active medication name in context")
    user_allergies: List[str] = Field(default_factory=list, max_length=30, description="Patient allergies")
    user_conditions: List[str] = Field(default_factory=list, max_length=30, description="Patient medical conditions")
    gemini_api_key: Optional[str] = Field(None, max_length=128, description="Optional BYOK Gemini API key")


class AgentQueryResponse(BaseModel):
    """Response containing synthesized answer and verified tool call audit traces."""
    answer: str = Field(..., description="Synthesized clinical answer grounded in tool execution results")
    tool_calls: List[ToolCallTrace] = Field(default_factory=list, description="List of tools invoked during query execution")
    is_ai_powered: bool = Field(..., description="Whether Gemini model was used directly")
    model_used: str = Field(..., description="Model identifier or deterministic orchestrator label")


class RetrievedChunkSchema(BaseModel):
    """Retrieved clinical monograph chunk with provenance metadata (Kalvium: Week 4 RAG)."""
    chunk_id: str
    medicine_name: str
    source_name: str
    source_url: Optional[str] = None
    jurisdiction: str
    section: str
    text: str
    similarity_score: float


class RAGQueryRequest(BaseModel):
    """Request payload for Retrieval-Augmented Generation inquiry."""
    query: str = Field(..., min_length=2, max_length=1000, description="Patient medical question")
    top_k: int = Field(default=3, ge=1, le=10, description="Number of vector chunks to retrieve")
    gemini_api_key: Optional[str] = Field(None, max_length=128, description="Optional BYOK Gemini API key")


class RAGQueryResponse(BaseModel):
    """Response containing grounded answer and retrieved vector chunks."""
    query: str
    answer: str
    retrieved_chunks: List[RetrievedChunkSchema] = Field(default_factory=list)
    model_used: str

