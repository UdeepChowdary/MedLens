"""API endpoints for personalized clinical health analysis and BYOK Gemini API validation."""

import asyncio
import json
from typing import Dict, Optional
from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import get_current_session, verify_analysis_ownership
from app.core.rate_limit import rate_limit
from app.database.session import get_db
from app.repositories.analysis_repository import AnalysisRepository
from app.schemas.personalization import (
    PersonalizeRequest,
    PersonalizeResponse,
    VerifyKeyRequest,
    VerifyKeyResponse,
    ChatStreamRequest,
    AgentQueryRequest,
    AgentQueryResponse,
    RAGQueryRequest,
    RAGQueryResponse,
)
from app.services.personalization_service import PersonalizationService
from app.services.clinical_agent_service import ClinicalAgentService
from app.services.rag.rag_service import ClinicalRAGService

router = APIRouter()


_ai_rate_limit = Depends(rate_limit("ai", "RATE_LIMIT_AI_PER_MINUTE"))


@router.post("", response_model=PersonalizeResponse, dependencies=[_ai_rate_limit])
async def personalize_analysis(
    request: PersonalizeRequest,
    session_id: str = Depends(get_current_session),
    db: AsyncSession = Depends(get_db),
) -> PersonalizeResponse:
    """Evaluates a medication against patient allergies and medical conditions.
    
    If an optional Gemini API key is provided, invokes Gemini for deep clinical cross-reactivity
    and tailored patient guidance; otherwise falls back to deterministic pharmacopeia rules.
    """
    product_context: Dict[str, str] = {}

    if request.analysis_id:
        repo = AnalysisRepository(db)
        record = await repo.get_by_id(request.analysis_id)
        if record:
            verify_analysis_ownership(record, session_id)
        if record and record.report_json:
            try:
                data = json.loads(record.report_json)
                product_context["name"] = data.get("product", {}).get("detected_name", "")
                product_context["manufacturer"] = data.get("product", {}).get("manufacturer", "")
                actives = data.get("active_ingredients", [])
                if actives and isinstance(actives, list):
                    first_act = actives[0]
                    product_context["active_ingredient"] = first_act.get("canonical_name", "")
                    strength = first_act.get("strength", {})
                    product_context["dosage"] = strength.get("raw_text", "")
                    # Append all actives if request didn't specify them
                    if not request.active_ingredients:
                        request.active_ingredients = [act.get("canonical_name", "") for act in actives if act.get("canonical_name")]
                    if not request.dosages:
                        request.dosages = [act.get("strength", {}).get("raw_text", "") for act in actives if act.get("strength", {}).get("raw_text")]
            except Exception:
                pass

    service = PersonalizationService()
    return await asyncio.to_thread(service.personalize, request=request, product_context=product_context)


@router.post("/verify-key", response_model=VerifyKeyResponse, dependencies=[_ai_rate_limit])
async def verify_gemini_key(
    request: VerifyKeyRequest,
) -> VerifyKeyResponse:
    """Live validation of a user-supplied Gemini API key."""
    service = PersonalizationService()
    return await asyncio.to_thread(service.verify_gemini_key, api_key=request.gemini_api_key)


@router.post("/chat/stream", dependencies=[_ai_rate_limit])
async def stream_personalization_chat(
    request: ChatStreamRequest,
) -> StreamingResponse:
    """Streams clinical AI consultation answers word-by-word via Server-Sent Events (SSE).
    
    Kalvium Placement Milestone Week 2: Streaming Responses.
    Streams chunked tokens as Server-Sent Events (text/event-stream)
    using Gemini generate_content_stream or deterministic pharmacopeia fallbacks.
    """
    service = PersonalizationService()
    return StreamingResponse(
        service.stream_chat_response(request),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/agent/query", response_model=AgentQueryResponse, dependencies=[_ai_rate_limit])
async def query_clinical_agent_with_tools(
    request: AgentQueryRequest,
    db: AsyncSession = Depends(get_db),
) -> AgentQueryResponse:
    """Clinical AI Agent with Function Calling / Tool Use (Kalvium Placement Milestone Week 3).
    
    Dynamically executes local database tools:
    - search_medicine_database(query)
    - check_drug_interaction(drug_a, drug_b)
    - get_monograph_safety(drug_or_salt)
    
    Returns synthesized clinical response grounded in live database queries along with tool call execution traces.
    """
    agent = ClinicalAgentService(db_session=db)
    return await agent.query_agent(request)


@router.post("/rag/query", response_model=RAGQueryResponse, dependencies=[_ai_rate_limit])
async def query_clinical_rag(
    request: RAGQueryRequest,
    db: AsyncSession = Depends(get_db),
) -> RAGQueryResponse:
    """Retrieval-Augmented Generation (RAG) over Clinical Monographs (Kalvium Placement Milestone Week 4).
    
    1. Embeds patient query into vector space.
    2. Retrieves top-K closest monograph passages using Cosine Similarity.
    3. Synthesizes clinical explanation citing official pharmacopeia sources.
    """
    rag_service = ClinicalRAGService()
    return await rag_service.aquery_rag(request, db_session=db)
