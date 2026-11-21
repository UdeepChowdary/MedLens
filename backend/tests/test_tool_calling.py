"""Unit & Integration Tests for Week 3 Kalvium Placement Milestone: AI Function Calling / Tool Use.

Verifies:
1. Local clinical database tool execution (search_medicine_database, check_drug_interaction, get_monograph_safety).
2. Autonomous tool dispatching via ClinicalAgentService.
3. Multi-tool execution for combination queries (e.g. Dolo + Combiflam duplicate therapy risk).
4. REST API endpoint /api/v1/personalize/agent/query returning answers and ToolCallTrace records.
"""

import pytest
from httpx import AsyncClient, ASGITransport
from app.main import app
from app.database.session import async_session_factory
from app.services.clinical_tools import (
    search_medicine_database,
    check_drug_interaction,
    get_monograph_safety,
)
from app.services.clinical_agent_service import ClinicalAgentService
from app.schemas.personalization import AgentQueryRequest


@pytest.mark.asyncio
async def test_search_medicine_database_tool():
    """Verify tool searches catalog and returns active composition."""
    async with async_session_factory() as session:
        result = await search_medicine_database(session, "Dolo 650")
        assert result.get("found") is True
        assert "Paracetamol" in str(result) or "Dolo 650" in str(result)


@pytest.mark.asyncio
async def test_check_drug_interaction_duplicate_paracetamol():
    """Verify tool detects duplicate Paracetamol therapy risk between Dolo 650 and Combiflam."""
    async with async_session_factory() as session:
        result = await check_drug_interaction(session, "Dolo 650", "Combiflam")
        assert result.get("interaction_found") is True
        assert result.get("severity") == "HIGH"
        assert result.get("risk_type") == "DUPLICATE_THERAPY"
        assert "Paracetamol" in result.get("shared_ingredient", "") or "DUPLICATE THERAPY" in result.get("clinical_warning", "")


@pytest.mark.asyncio
async def test_clinical_agent_service_orchestration():
    """Verify ClinicalAgentService dynamically calls tools and attaches ToolCallTrace records."""
    async with async_session_factory() as session:
        agent = ClinicalAgentService(session)
        req = AgentQueryRequest(
            user_query="Can I take Dolo 650 with Combiflam?",
            user_allergies=[],
            user_conditions=[],
        )
        response = await agent.query_agent(req)
        assert len(response.tool_calls) >= 1
        tool_names = [tc.tool_name for tc in response.tool_calls]
        assert "check_drug_interaction" in tool_names or "search_medicine_database" in tool_names
        assert "Paracetamol" in response.answer or "Duplicate" in response.answer or "DUPLICATE" in response.answer


@pytest.mark.asyncio
async def test_agent_query_api_endpoint():
    """Verify HTTP POST /api/v1/personalize/agent/query returns 200 with grounded answer and tool trace."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        payload = {
            "user_query": "Can I combine Aspirin and Ibuprofen?",
            "user_allergies": [],
            "user_conditions": [],
        }
        res = await client.post("/api/v1/personalize/agent/query", json=payload)
        assert res.status_code == 200
        data = res.json()
        assert "answer" in data
        assert "tool_calls" in data
        assert len(data["tool_calls"]) > 0
        assert data["tool_calls"][0]["tool_name"] in ["check_drug_interaction", "search_medicine_database"]
