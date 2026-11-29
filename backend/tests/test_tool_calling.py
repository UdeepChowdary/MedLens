"""Unit & Integration Tests for Week 3 Kalvium Placement Milestone: AI Function Calling / Tool Use.

Verifies:
1. Local clinical database tool execution (search_medicine_database, check_drug_interaction, get_monograph_safety).
2. Autonomous tool dispatching via ClinicalAgentService.
3. Multi-tool execution for combination queries (e.g. Dolo + Combiflam duplicate therapy risk).
4. REST API endpoint /api/v1/personalize/agent/query returning answers and ToolCallTrace records.
"""

from types import SimpleNamespace
import pytest
from google import genai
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


@pytest.mark.asyncio
async def test_clinical_agent_non_blocking_gemini_tool_calls(monkeypatch: pytest.MonkeyPatch):
    """Verify _query_gemini_with_tools executes client.aio and thread-offloaded sync mocks without blocking."""
    async with async_session_factory() as session:
        agent = ClinicalAgentService(session)
        req = AgentQueryRequest(
            user_query="Tell me about Dolo 650.",
            gemini_api_key="AIzaSyFakeAgentKey1234567890",
        )

        # 1. Async client.aio.models.generate_content
        class FakeAioModels:
            def __init__(self):
                self.calls = 0

            async def generate_content(self, **_kwargs):
                self.calls += 1
                if self.calls == 1:
                    return SimpleNamespace(
                        function_calls=[
                            SimpleNamespace(name="search_medicine_database", args={"query": "Dolo 650"})
                        ],
                        text=None,
                    )
                return SimpleNamespace(function_calls=None, text="Dolo 650 contains Paracetamol 650 mg.")

        class FakeAioClient:
            def __init__(self, api_key: str):
                self.aio = SimpleNamespace(models=FakeAioModels())
                self.models = SimpleNamespace()

        monkeypatch.setattr(genai, "Client", FakeAioClient)
        res_aio = await agent.query_agent(req)
        assert res_aio.is_ai_powered is True
        assert len(res_aio.tool_calls) == 1
        assert res_aio.tool_calls[0].tool_name == "search_medicine_database"
        assert "Paracetamol" in res_aio.answer

        # 2. Sync-only client.models.generate_content offloaded via asyncio.to_thread
        class FakeSyncModels:
            def __init__(self):
                self.calls = 0

            def generate_content(self, **_kwargs):
                self.calls += 1
                if self.calls == 1:
                    return SimpleNamespace(
                        function_calls=[
                            SimpleNamespace(name="search_medicine_database", args={"query": "Dolo 650"})
                        ],
                        text=None,
                    )
                return SimpleNamespace(function_calls=None, text="Verified via thread offload.")

        class FakeSyncClient:
            def __init__(self, api_key: str):
                self.models = FakeSyncModels()

        monkeypatch.setattr(genai, "Client", FakeSyncClient)
        res_sync = await agent.query_agent(req)
        assert res_sync.is_ai_powered is True
        assert len(res_sync.tool_calls) == 1
        assert "thread offload" in res_sync.answer


@pytest.mark.asyncio
async def test_dietary_query_does_not_treat_food_as_drug():
    """Verify 'take <drug> with food or milk?' does not invoke check_drug_interaction with 'food or milk'."""
    async with async_session_factory() as session:
        agent = ClinicalAgentService(session)
        req = AgentQueryRequest(
            user_query="Can I take this medicine with food or milk?",
            current_product="Dolo 650",
        )
        res = await agent.query_agent(req)
        tool_names = [tc.tool_name for tc in res.tool_calls]
        assert "check_drug_interaction" not in tool_names
        assert "search_medicine_database" in tool_names
        assert "get_monograph_safety" in tool_names
        assert all("food" not in str(tc.tool_args).lower() for tc in res.tool_calls)


@pytest.mark.asyncio
async def test_major_db_interaction_and_no_intra_product_leak_or_self_interaction():
    """Verify MAJOR DB interactions alert properly, Augmentin+Cetirizine doesn't leak FDC pair, and Dolo 650 doesn't self-interact."""
    async with async_session_factory() as session:
        agent = ClinicalAgentService(session)

        # 1. Seeded MAJOR interaction must trigger High Interaction Risk Alert (not "No direct severe interaction found")
        res_major = await agent.query_agent(
            AgentQueryRequest(user_query="Can I combine Clopidogrel and Omeprazole?")
        )
        assert "Clinical Safety Alert" in res_major.answer
        assert "MAJOR" in res_major.answer
        assert "CYP2C19" in res_major.answer

        # 2. Single drug Dolo 650 inquiry must not match both "Dolo" and "Dolo 650" into self-interaction
        res_single = await agent.query_agent(
            AgentQueryRequest(user_query="What is in Dolo 650?", current_product="Dolo 650")
        )
        assert all(tc.tool_name != "check_drug_interaction" for tc in res_single.tool_calls)

        # 3. Fixed-dose combo Augmentin 625 Duo + unrelated Cetirizine must NOT leak Amoxicillin+Clavulanic internal pair
        res_fdc = await check_drug_interaction(session, "Augmentin 625 Duo", "Cetirizine")
        assert res_fdc["interaction_found"] is False

        # 4. Non-Paracetamol duplicate therapy must not quote Paracetamol hepatotoxicity
        res_dup_met = await check_drug_interaction(session, "Glycomet 500", "Metformin")
        assert res_dup_met["interaction_found"] is True
        assert res_dup_met["risk_type"] == "DUPLICATE_THERAPY"
        assert "Paracetamol" not in res_dup_met["clinical_warning"]


@pytest.mark.asyncio
async def test_clinical_agent_max_tool_turns_guard_and_unknown_tool_recovery(monkeypatch: pytest.MonkeyPatch):
    """Verify MAX_TOOL_TURNS terminates infinite tool loops and unknown tool calls recover cleanly."""
    async with async_session_factory() as session:
        agent = ClinicalAgentService(session)

        class RunawayModels:
            def __init__(self):
                self.calls = 0

            async def generate_content(self, **kwargs):
                self.calls += 1
                config = kwargs.get("config")
                # Final synthesis turn passes config without tools
                if not getattr(config, "tools", None):
                    return SimpleNamespace(function_calls=None, text="Final bounded synthesis after turn budget.")
                if self.calls == 1:
                    return SimpleNamespace(
                        function_calls=[SimpleNamespace(name="nonexistent_tool", args={"foo": "bar"})],
                        text=None,
                    )
                return SimpleNamespace(
                    function_calls=[SimpleNamespace(name="search_medicine_database", args={"query": "Dolo 650"})],
                    text=None,
                )

        class RunawayClient:
            def __init__(self, api_key: str):
                self.aio = SimpleNamespace(models=RunawayModels())
                self.models = SimpleNamespace()

        monkeypatch.setattr(genai, "Client", RunawayClient)
        req = AgentQueryRequest(
            user_query="Check Dolo 650 repeatedly",
            gemini_api_key="AIzaSyFakeLoopGuardKey12345",
        )
        res = await agent.query_agent(req)
        assert res.is_ai_powered is True
        assert len(res.tool_calls) == agent.MAX_TOOL_TURNS
        assert "error" in res.tool_calls[0].tool_result
        assert "Final bounded synthesis" in res.answer
