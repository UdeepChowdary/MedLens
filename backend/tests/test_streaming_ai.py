"""Tests for Week 2 Kalvium Placement Milestone: Streaming AI Responses.

Verifies:
1. SSE protocol generation (text/event-stream format, chunk framing).
2. Word-by-word streaming through PersonalizationService.
3. Fast fallback streaming when no external key is present.
4. FastAPI async streaming endpoint /api/v1/personalize/chat/stream.
"""

import json
import pytest
from httpx import AsyncClient, ASGITransport
from app.main import app
from app.schemas.personalization import ChatStreamRequest
from app.services.personalization_service import PersonalizationService


@pytest.mark.asyncio
async def test_stream_chat_service_fallback():
    """Verify stream_chat_response yields SSE-formatted events with words."""
    service = PersonalizationService()
    req = ChatStreamRequest(
        product_name="Amoxicillin 500mg",
        active_ingredients=["Amoxicillin"],
        dosages=["500 mg"],
        user_question="Can I take this medication with food?",
        user_allergies=[],
        user_conditions=[],
    )

    chunks = []
    async for sse_event in service.stream_chat_response(req):
        assert sse_event.startswith("data: ")
        assert sse_event.endswith("\n\n")
        json_str = sse_event[len("data: "):-2]
        payload = json.loads(json_str)
        assert "chunk" in payload
        assert "done" in payload
        chunks.append(payload["chunk"])
        if payload["done"]:
            break

    full_text = "".join(chunks)
    assert len(full_text) > 20
    assert "Amoxicillin" in full_text or "food" in full_text.lower() or "medication" in full_text.lower()


@pytest.mark.asyncio
async def test_stream_chat_api_endpoint():
    """Verify HTTP POST /api/v1/personalize/chat/stream returns 200 and text/event-stream."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        payload = {
            "product_name": "Paracetamol 650mg",
            "active_ingredients": ["Paracetamol"],
            "dosages": ["650 mg"],
            "user_question": "What is the maximum daily dose?",
            "user_allergies": [],
            "user_conditions": ["Liver Disease"],
        }
        response = await client.post("/api/v1/personalize/chat/stream", json=payload)
        assert response.status_code == 200
        assert "text/event-stream" in response.headers.get("content-type", "")

        body_lines = response.text.split("\n\n")
        valid_events = [line for line in body_lines if line.startswith("data: ")]
        assert len(valid_events) > 0

        first_data = json.loads(valid_events[0][len("data: "):])
        assert "chunk" in first_data
