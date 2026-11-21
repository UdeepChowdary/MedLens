"""Unit and Integration Tests for Week 4 Kalvium Placement Milestone: RAG Pipeline.

Verifies:
1. In-memory Cosine Vector Store initialization and passage chunking.
2. Cosine similarity score calculation between normalized embedding vectors.
3. Semantic retrieval of top-K monograph chunks (e.g. Paracetamol hepatotoxicity vs Pantoprazole).
4. Grounded answer synthesis citing [Source 1], [Source 2].
5. FastAPI endpoint POST /api/v1/personalize/rag/query.
"""

import pytest
from httpx import AsyncClient, ASGITransport
from app.main import app
from app.services.rag.vector_store import (
    clinical_vector_store,
    cosine_similarity,
    _compute_offline_embedding,
)
from app.services.rag.rag_service import ClinicalRAGService
from app.schemas.personalization import RAGQueryRequest


def test_cosine_similarity_math():
    """Verify cosine similarity returns 1.0 for identical vectors and 0.0 for orthogonal ones."""
    v1 = [1.0, 0.0, 0.0]
    v2 = [1.0, 0.0, 0.0]
    v3 = [0.0, 1.0, 0.0]
    assert cosine_similarity(v1, v2) == pytest.approx(1.0, abs=1e-5)
    assert cosine_similarity(v1, v3) == pytest.approx(0.0, abs=1e-5)


def test_vector_store_retrieval():
    """Verify vector search retrieves top semantically related monograph chunks."""
    rag_service = ClinicalRAGService()
    req = RAGQueryRequest(
        query="What are the boxed warnings and liver toxicity risks for Paracetamol overdose?",
        top_k=2,
    )
    res = rag_service.query_rag(req)
    assert len(res.retrieved_chunks) == 2
    top_chunk = res.retrieved_chunks[0]
    assert "Paracetamol" in top_chunk.medicine_name or "Acetaminophen" in top_chunk.medicine_name
    assert top_chunk.similarity_score > 0.0
    assert "[Source 1" in res.answer


@pytest.mark.asyncio
async def test_rag_api_endpoint():
    """Verify HTTP POST /api/v1/personalize/rag/query returns 200 with grounded answer and citations."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        payload = {
            "query": "How does Pantoprazole sodium inhibit gastric acid secretion?",
            "top_k": 2,
        }
        res = await client.post("/api/v1/personalize/rag/query", json=payload)
        assert res.status_code == 200
        data = res.json()
        assert "answer" in data
        assert "retrieved_chunks" in data
        assert len(data["retrieved_chunks"]) > 0
        assert "Pantoprazole" in str(data["retrieved_chunks"])
        assert "[Source" in data["answer"]
