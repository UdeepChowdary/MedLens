"""MedLens Clinical AI Agent with Function Calling / Tool Use (Kalvium: Week 3 Tool Use).

Orchestrates multi-turn AI reasoning with dynamic execution of database tools:
- search_medicine_database
- check_drug_interaction
- get_monograph_safety
"""

import asyncio
import inspect
import re
from typing import Dict, Any, List, Optional
from sqlalchemy.ext.asyncio import AsyncSession

from app.schemas.personalization import (
    ToolCallTrace,
    AgentQueryRequest,
    AgentQueryResponse,
)
from app.services.clinical_tools import (
    search_medicine_database,
    check_drug_interaction,
    get_monograph_safety,
)
from app.core.logging import logger


class ClinicalAgentService:
    """Intelligent clinical pharmacology agent utilizing dynamic database tool calling."""

    def __init__(self, db_session: AsyncSession):
        self.db = db_session

    async def execute_tool(self, tool_name: str, tool_args: Dict[str, Any]) -> Dict[str, Any]:
        """Dispatches dynamic function call to the corresponding database tool."""
        if tool_name == "search_medicine_database":
            query = tool_args.get("query", "")
            return await search_medicine_database(self.db, query)
        elif tool_name == "check_drug_interaction":
            drug_a = tool_args.get("drug_a", "")
            drug_b = tool_args.get("drug_b", "")
            return await check_drug_interaction(self.db, drug_a, drug_b)
        elif tool_name == "get_monograph_safety":
            drug_or_salt = tool_args.get("drug_or_salt", "")
            return await get_monograph_safety(self.db, drug_or_salt)
        else:
            return {"error": f"Unknown tool '{tool_name}' requested."}

    async def query_agent(self, request: AgentQueryRequest) -> AgentQueryResponse:
        """Processes patient question using Function Calling with database tools."""
        api_key = request.gemini_api_key

        if api_key and api_key.strip().startswith("AIzaSy"):
            try:
                return await self._query_gemini_with_tools(request, api_key.strip())
            except Exception as exc:
                logger.warning(f"Gemini Tool Calling API exception: {exc}. Using deterministic clinical tool runner.")

        return await self._query_deterministic_tool_runner(request)

    @staticmethod
    async def _generate_content_async(client: Any, **kwargs: Any) -> Any:
        """Executes Gemini generate_content asynchronously without blocking the event loop."""
        aio_models = getattr(getattr(client, "aio", None), "models", None)
        if aio_models is not None and hasattr(aio_models, "generate_content"):
            res = aio_models.generate_content(**kwargs)
            return await res if inspect.isawaitable(res) else res
        return await asyncio.to_thread(client.models.generate_content, **kwargs)

    async def _query_gemini_with_tools(
        self, request: AgentQueryRequest, api_key: str
    ) -> AgentQueryResponse:
        """Uses Google GenAI SDK to perform model-driven function calling."""
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=api_key)

        tools = [
            types.Tool(function_declarations=[
                types.FunctionDeclaration(
                    name="search_medicine_database",
                    description="Searches MedLens database for a medicine brand or salt to check its formulation and manufacturer.",
                    parameters=types.Schema(
                        type="OBJECT",
                        properties={
                            "query": types.Schema(type="STRING", description="Medicine brand name or chemical salt name.")
                        },
                        required=["query"]
                    )
                ),
                types.FunctionDeclaration(
                    name="check_drug_interaction",
                    description="Checks drug-drug interactions and duplicate therapy risks between two medicines or active ingredients.",
                    parameters=types.Schema(
                        type="OBJECT",
                        properties={
                            "drug_a": types.Schema(type="STRING", description="First medicine name."),
                            "drug_b": types.Schema(type="STRING", description="Second medicine name.")
                        },
                        required=["drug_a", "drug_b"]
                    )
                ),
                types.FunctionDeclaration(
                    name="get_monograph_safety",
                    description="Retrieves contraindications, precautions, and boxed warnings for a medicine.",
                    parameters=types.Schema(
                        type="OBJECT",
                        properties={
                            "drug_or_salt": types.Schema(type="STRING", description="Medicine or active ingredient name.")
                        },
                        required=["drug_or_salt"]
                    )
                )
            ])
        ]

        system_instruction = (
            "You are the MedLens Chief Clinical AI Consultant. "
            "You MUST use the provided tools to query the database before answering questions regarding "
            "drug combinations, active formulations, or contraindications. "
            "Never guess drug formulations or interactions without checking the tools. "
            "Synthesize your final answer with clear headings, clinical risk assessment, and doctor consultation warnings."
        )

        user_content = (
            f"User Question: {request.user_query}\n"
            f"Context Medication: {request.current_product or 'None specified'}\n"
            f"Documented Allergies: {', '.join(request.user_allergies) or 'None'}\n"
            f"Medical Conditions: {', '.join(request.user_conditions) or 'None'}"
        )

        # Initial turn: Send question with available tools
        response = await self._generate_content_async(
            client,
            model="gemini-2.5-flash",
            contents=user_content,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                tools=tools,
                temperature=0.2,
            ),
        )

        tool_traces: List[ToolCallTrace] = []

        # Check if model requested function calls
        if response.function_calls:
            # Multi-turn execution
            tool_content_parts = []
            for call in response.function_calls:
                call_args = dict(call.args) if call.args else {}
                result = await self.execute_tool(call.name, call_args)
                tool_traces.append(ToolCallTrace(
                    tool_name=call.name,
                    tool_args=call_args,
                    tool_result=result
                ))
                tool_content_parts.append(
                    types.Part.from_function_response(
                        name=call.name,
                        response={"result": result}
                    )
                )

            # Send tool execution results back to model to get final synthesized response
            final_turn = await self._generate_content_async(
                client,
                model="gemini-2.5-flash",
                contents=[
                    types.Content(role="user", parts=[types.Part.from_text(text=user_content)]),
                    types.Content(role="model", parts=[types.Part.from_function_call(name=c.name, args=dict(c.args or {})) for c in response.function_calls]),
                    types.Content(role="user", parts=tool_content_parts)
                ],
                config=types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    temperature=0.2,
                ),
            )

            return AgentQueryResponse(
                answer=final_turn.text or "Completed clinical analysis using tool results.",
                tool_calls=tool_traces,
                is_ai_powered=True,
                model_used="gemini-2.5-flash (Function Calling)",
            )

        # Direct text response if no tool call was required
        return AgentQueryResponse(
            answer=response.text or "Analysis completed.",
            tool_calls=[],
            is_ai_powered=True,
            model_used="gemini-2.5-flash",
        )

    async def _query_deterministic_tool_runner(
        self, request: AgentQueryRequest
    ) -> AgentQueryResponse:
        """Deterministic tool orchestrator for offline/evaluator mode without external API key.

        Parses question intent, invokes real database tools, and formats the response with tool call traces.
        """
        query_text = request.user_query
        lower = query_text.lower()
        tool_traces: List[ToolCallTrace] = []

        # 1. Detect Interaction / Combination Question (e.g. "Can I take Dolo with Combiflam?")
        interaction_pattern = re.search(r"(?:take|combine|use|mix)\s+([a-zA-Z0-9\s\-]+?)\s+(?:with|and)\s+([a-zA-Z0-9\s\-]+?)(?:\?|$|\.|\,)", query_text, re.IGNORECASE)
        dietary_companions = {"food", "milk", "water", "meal", "meals", "breakfast", "lunch", "dinner", "empty stomach", "tea", "coffee", "juice"}
        is_dietary_query = False
        if interaction_pattern:
            rhs = interaction_pattern.group(2).lower().strip()
            rhs_tokens = set(re.findall(r"[a-z]+", rhs))
            if rhs_tokens and rhs_tokens.issubset(dietary_companions | {"a", "an", "the", "or", "some"}):
                interaction_pattern = None
                is_dietary_query = True
        
        # Candidate drugs extracted
        drug_candidates = []
        known_drugs = ["dolo", "dolo 650", "combiflam", "pan 40", "pantoprazole", "paracetamol", "ibuprofen", "aspirin", "ecosprin", "zerodol-sp", "augmentin", "cetirizine", "metformin"]
        for kd in known_drugs:
            if re.search(rf"\b{re.escape(kd)}\b", lower):
                drug_candidates.append(kd.title())

        # If context product provided, add it
        if request.current_product and request.current_product not in drug_candidates:
            drug_candidates.insert(0, request.current_product)

        # CASE A: Two medicines identified -> Call check_drug_interaction
        has_pair_clue = (
            len(drug_candidates) >= 2
            or interaction_pattern is not None
            or ("with" in lower and not is_dietary_query and not any(d in lower for d in dietary_companions) and len(drug_candidates) >= 1)
        )
        if has_pair_clue:
            drug_a = drug_candidates[0] if len(drug_candidates) > 0 else (interaction_pattern.group(1).strip() if interaction_pattern else "Medicine A")
            drug_b = drug_candidates[1] if len(drug_candidates) > 1 else (interaction_pattern.group(2).strip() if interaction_pattern else "Medicine B")

            # First tool call: search_medicine_database for drug_b if unknown
            search_res = await self.execute_tool("search_medicine_database", {"query": drug_b})
            tool_traces.append(ToolCallTrace(
                tool_name="search_medicine_database",
                tool_args={"query": drug_b},
                tool_result=search_res,
            ))

            # Second tool call: check_drug_interaction between both drugs
            interaction_res = await self.execute_tool("check_drug_interaction", {"drug_a": drug_a, "drug_b": drug_b})
            tool_traces.append(ToolCallTrace(
                tool_name="check_drug_interaction",
                tool_args={"drug_a": drug_a, "drug_b": drug_b},
                tool_result=interaction_res,
            ))

            severity = interaction_res.get("severity", "UNKNOWN")
            warning = interaction_res.get("clinical_warning", "")
            risk_type = interaction_res.get("risk_type", "CLINICAL_ASSESSMENT")

            if severity == "HIGH":
                answer = (
                    f"### ⚠️ Clinical Safety Alert: High Interaction Risk\n\n"
                    f"**Drugs Evaluated:** {drug_a} + {drug_b}\n\n"
                    f"**Tool Invocation Result:** `{risk_type}` (Severity: **{severity}**)\n\n"
                    f"{warning}\n\n"
                    f"#### Recommended Clinical Actions:\n"
                    f"1. **Do not ingest simultaneously** without consulting a prescribing doctor or pharmacist.\n"
                    f"2. Check total daily dosage: if both products share active ingredients, space doses or select an alternative without duplicate molecules.\n"
                    f"3. Seek emergency medical attention if you experience severe abdominal pain, dark stools, or signs of jaundice (yellowing skin/eyes)."
                )
            else:
                answer = (
                    f"### ℹ️ Clinical Co-Administration Evaluation\n\n"
                    f"**Drugs Evaluated:** {drug_a} + {drug_b}\n\n"
                    f"**Tool Invocation Result:** No direct severe interaction found in the active database registry.\n\n"
                    f"{warning}\n\n"
                    f"Always maintain prescribed intervals between dosages and report any unusual symptoms."
                )

            return AgentQueryResponse(
                answer=answer,
                tool_calls=tool_traces,
                is_ai_powered=False,
                model_used="MedLens Clinical Tool Orchestrator (Deterministic)",
            )

        # CASE B: Formulation / Ingredient Inquiry (e.g. "What is in Zerodol-SP?")
        target = drug_candidates[0] if drug_candidates else (request.current_product or "Medication")
        search_res = await self.execute_tool("search_medicine_database", {"query": target})
        tool_traces.append(ToolCallTrace(
            tool_name="search_medicine_database",
            tool_args={"query": target},
            tool_result=search_res,
        ))

        safety_res = await self.execute_tool("get_monograph_safety", {"drug_or_salt": target})
        tool_traces.append(ToolCallTrace(
            tool_name="get_monograph_safety",
            tool_args={"drug_or_salt": target},
            tool_result=safety_res,
        ))

        if search_res.get("found"):
            brand = search_res.get("brand_name", target)
            mfg = search_res.get("manufacturer", "Manufacturer")
            actives = search_res.get("active_ingredients", [])
            actives_str = ", ".join([f"{a['canonical_name']} ({a.get('strength', 'standard dose')})" for a in actives]) or "Pharmaceutical entity"

            precautions = safety_res.get("precautions", ["Follow prescribed directions."])
            contraindications = safety_res.get("contraindications", ["Hypersensitivity to active ingredients."])

            answer = (
                f"### 📋 Verified Pharmaceutical Formulation for {brand}\n\n"
                f"- **Manufacturer:** {mfg}\n"
                f"- **Active Formulation:** {actives_str}\n\n"
                f"#### Verified Monograph Guidance:\n"
                f"- **Precautions:** {'; '.join(precautions)}\n"
                f"- **Contraindications:** {'; '.join(contraindications)}\n\n"
                f"*Data grounded via MedLens database tool execution.*"
            )
        else:
            answer = (
                f"I queried the MedLens database using `search_medicine_database('{target}')`, but no catalog match was returned. "
                f"Please ensure correct spelling or consult a licensed pharmacist."
            )

        return AgentQueryResponse(
            answer=answer,
            tool_calls=tool_traces,
            is_ai_powered=False,
            model_used="MedLens Clinical Tool Orchestrator (Deterministic)",
        )
