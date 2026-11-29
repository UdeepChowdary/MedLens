"""Unit and Integration Tests for Week 4 Kalvium Placement Milestone: RAG Pipeline.

Verifies:
1. In-memory Cosine Vector Store initialization and passage chunking.
2. Cosine similarity score calculation between normalized embedding vectors.
3. Semantic retrieval of top-K monograph chunks (e.g. Paracetamol hepatotoxicity vs Pantoprazole).
4. Grounded answer synthesis citing [Source 1], [Source 2].
5. FastAPI endpoint POST /api/v1/personalize/rag/query.
"""

import math
from types import SimpleNamespace
import pytest
from httpx import AsyncClient, ASGITransport
from google import genai
from app.main import app
from app.services.rag.vector_store import (
    ClinicalVectorStore,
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


def _make_768d_vec(primary_idx: int, weight: float = 5.0) -> list[float]:
    """Builds an unnormalized 768d vector dominated by primary_idx to test L2 normalization + cosine ranking."""
    vec = [0.01] * 768
    vec[primary_idx] = weight
    return vec


def test_online_768d_rag_retrieval_with_lazy_cache(monkeypatch: pytest.MonkeyPatch):
    """Verify 768d online query + lazily cached 768d chunk embeddings return ranked results."""
    rag_service = ClinicalRAGService()
    saved_online = [c.online_embedding for c in clinical_vector_store.chunks]
    for c in clinical_vector_store.chunks:
        c.online_embedding = None

    embed_calls: list[str] = []

    class FakeModels:
        def embed_content(self, model: str, contents: str):
            embed_calls.append(contents)
            if "Paracetamol" in contents or "liver" in contents:
                return SimpleNamespace(embedding=SimpleNamespace(values=_make_768d_vec(0, 10.0)))
            return SimpleNamespace(embedding=SimpleNamespace(values=_make_768d_vec(100, 10.0)))

        def generate_content(self, model: str, contents: str, config=None):
            return SimpleNamespace(text="Paracetamol hepatotoxicity guidance [Source 1].")

    class FakeClient:
        def __init__(self, api_key: str):
            self.models = FakeModels()

    monkeypatch.setattr(genai, "Client", FakeClient)

    try:
        req = RAGQueryRequest(
            query="Paracetamol liver toxicity",
            gemini_api_key="AIzaSyFakeTestKey1234567890",
            top_k=2,
        )
        res = rag_service.query_rag(req)
        assert len(res.retrieved_chunks) == 2
        assert "Paracetamol" in res.retrieved_chunks[0].medicine_name
        assert res.retrieved_chunks[0].similarity_score > 0.5
        assert res.model_used == "gemini-2.5-flash + text-embedding-004 (RAG)"
        assert "[Source 1]" in res.answer

        # Verify unit L2 normalization on cached 768d chunk vectors
        first_online = clinical_vector_store.chunks[0].online_embedding
        assert first_online is not None and len(first_online) == 768
        norm = math.sqrt(sum(v * v for v in first_online))
        assert norm == pytest.approx(1.0, abs=1e-5)

        # Second query should reuse cached chunk embeddings (only 1 embed_content call for the query)
        calls_before = len(embed_calls)
        res2 = rag_service.query_rag(req)
        assert len(res2.retrieved_chunks) == 2
        assert len(embed_calls) - calls_before == 1
    finally:
        for c, prev in zip(clinical_vector_store.chunks, saved_online):
            c.online_embedding = prev


def test_online_rag_dimension_mismatch_and_partial_error_fallback(monkeypatch: pytest.MonkeyPatch):
    """Verify dimension mismatch or partial online embedding failures fall back to 512d retrieval."""
    # 1. Direct vector store search dimension isolation check
    store = ClinicalVectorStore()
    store.add_chunk(
        chunk_id="c1",
        medicine_name="Paracetamol",
        source_name="IPC",
        jurisdiction="IN",
        section="DOSAGE",
        text="Paracetamol adult dose 500 mg.",
    )
    assert store.search([1.0] * 768, top_k=1, threshold=0.05) == []

    # 2. Full-chunk embedding failure after query succeeds in 768d -> falls back to 512d retrieval
    rag_service = ClinicalRAGService()
    saved_online = [c.online_embedding for c in clinical_vector_store.chunks]
    for c in clinical_vector_store.chunks:
        c.online_embedding = None

    class ChunkFailingModels:
        def embed_content(self, model: str, contents: str):
            if contents == "Paracetamol overdose liver toxicity":
                return SimpleNamespace(embeddings=[SimpleNamespace(values=_make_768d_vec(0, 10.0))])
            raise RuntimeError("Simulated chunk embedding quota failure")

        def generate_content(self, model: str, contents: str, config=None):
            return SimpleNamespace(text="Fallback retrieved answer [Source 1].")

    class ChunkFailingClient:
        def __init__(self, api_key: str):
            self.models = ChunkFailingModels()

    monkeypatch.setattr(genai, "Client", ChunkFailingClient)

    try:
        req = RAGQueryRequest(
            query="Paracetamol overdose liver toxicity",
            gemini_api_key="AIzaSyFakeTestKey1234567890",
            top_k=2,
        )
        res = rag_service.query_rag(req)
        assert len(res.retrieved_chunks) > 0
        assert "Paracetamol" in res.retrieved_chunks[0].medicine_name
        assert res.model_used == "gemini-2.5-flash + offline-ngram-512d (RAG)"

        # 3. Partial chunk failure where an unrelated chunk DOES match in 768d while Paracetamol chunks failed:
        # Must still fall back to full 512d corpus so Paracetamol is not silently dropped.
        for c in clinical_vector_store.chunks:
            c.online_embedding = None

        class PartialUnrelatedMatchModels:
            def embed_content(self, model: str, contents: str):
                if contents == "Paracetamol overdose liver toxicity":
                    return SimpleNamespace(embeddings=[SimpleNamespace(values=_make_768d_vec(0, 10.0))])
                if "Metformin" in contents:
                    return SimpleNamespace(embeddings=[SimpleNamespace(values=_make_768d_vec(0, 10.0))])
                raise RuntimeError("Simulated partial chunk embedding quota failure")

            def generate_content(self, model: str, contents: str, config=None):
                return SimpleNamespace(text="Partial fallback retrieved answer [Source 1].")

        class PartialUnrelatedMatchClient:
            def __init__(self, api_key: str):
                self.models = PartialUnrelatedMatchModels()

        monkeypatch.setattr(genai, "Client", PartialUnrelatedMatchClient)
        res_partial = rag_service.query_rag(req)
        assert len(res_partial.retrieved_chunks) > 0
        assert "Paracetamol" in res_partial.retrieved_chunks[0].medicine_name
        assert res_partial.model_used == "gemini-2.5-flash + offline-ngram-512d (RAG)"

        # 4. Query embedding failure (falls back inside embed_text to 512d) must also report offline-ngram-512d
        class QueryFailingModels:
            def embed_content(self, model: str, contents: str):
                raise RuntimeError("Simulated query embed failure")

            def generate_content(self, model: str, contents: str, config=None):
                return SimpleNamespace(text="Query fallback answer [Source 1].")

        class QueryFailingClient:
            def __init__(self, api_key: str):
                self.models = QueryFailingModels()

        monkeypatch.setattr(genai, "Client", QueryFailingClient)
        res_query_fail = rag_service.query_rag(req)
        assert len(res_query_fail.retrieved_chunks) > 0
        assert "Paracetamol" in res_query_fail.retrieved_chunks[0].medicine_name
        assert res_query_fail.model_used == "gemini-2.5-flash + offline-ngram-512d (RAG)"
    finally:
        for c, prev in zip(clinical_vector_store.chunks, saved_online):
            c.online_embedding = prev


def test_expanded_indian_monograph_rag_retrieval():
    """Verify expanded baseline corpus retrieves Telmisartan pregnancy & Clopidogrel CYP2C19 risks."""
    rag_service = ClinicalRAGService()
    res_telma = rag_service.query_rag(RAGQueryRequest(query="Telmisartan pregnancy fetal risk", top_k=2))
    assert len(res_telma.retrieved_chunks) > 0
    assert any("Telmisartan" in c.medicine_name for c in res_telma.retrieved_chunks)

    res_clop = rag_service.query_rag(RAGQueryRequest(query="Clopidogrel CYP2C19 Omeprazole", top_k=2))
    assert len(res_clop.retrieved_chunks) > 0
    assert any("Clopidogrel" in c.medicine_name for c in res_clop.retrieved_chunks)


def test_out_of_domain_rag_query_abstains():
    """Verify completely unindexed topics (e.g. Warfarin) abstain cleanly above similarity threshold."""
    rag_service = ClinicalRAGService()
    res = rag_service.query_rag(RAGQueryRequest(query="Warfarin INR vitamin K reversal", top_k=3))
    assert res.retrieved_chunks == []
    assert "No relevant clinical monograph passages found" in res.answer


@pytest.mark.asyncio
async def test_rag_aquery_db_synonym_recall(db_session):
    """Verify aquery_rag syncs full DB catalog with IngredientAlias synonyms (Acetaminophen -> Paracetamol)."""
    rag_service = ClinicalRAGService()
    res = await rag_service.aquery_rag(
        RAGQueryRequest(query="Acetaminophen hepatotoxicity maximum daily dose", top_k=5),
        db_session=db_session,
    )
    assert len(res.retrieved_chunks) > 0
    assert any("Paracetamol" in c.medicine_name or "Dolo" in c.medicine_name for c in res.retrieved_chunks)
    assert len(clinical_vector_store.chunks) > 10




def test_hybrid_bm25_and_clinical_synonym_recall() -> None:
    """Verifies hybrid cosine+BM25 search and clinical synonym expansion (hepatic injury <-> liver toxicity)."""
    from app.services.rag.rag_service import ensure_vector_store_seeded
    from app.services.rag.vector_store import (
        ClinicalVectorStore,
        _compute_offline_embedding,
    )

    ensure_vector_store_seeded()

    # 1. Seeded Paracetamol hepatotoxicity / liver injury chunk matches "hepatic injury"
    seeded_matches = clinical_vector_store.search_hybrid(
        "hepatic injury",
        _compute_offline_embedding("hepatic injury"),
        top_k=3,
        threshold=0.25,
    )
    assert len(seeded_matches) > 0
    assert any("Paracetamol" in c.medicine_name for c, _ in seeded_matches)

    # 2. Controlled isolation check for bidirectional synonym expansion
    isolated_store = ClinicalVectorStore()
    isolated_store.add_chunk(
        chunk_id="syn-liver-toxicity",
        medicine_name="Acetaminophen",
        source_name="Test Monograph",
        source_url="https://example.org/liver",
        jurisdiction="US",
        section="BOXED WARNING",
        text="Overdose causes severe liver toxicity and acute hepatocellular necrosis.",
    )
    isolated_store.add_chunk(
        chunk_id="syn-unrelated",
        medicine_name="Ascorbic Acid",
        source_name="Test Supplement",
        source_url="https://example.org/vitc",
        jurisdiction="US",
        section="NUTRITION",
        text="Water-soluble vitamin supporting collagen synthesis and dietary intake.",
    )

    fwd = isolated_store.search_hybrid(
        "hepatic injury",
        _compute_offline_embedding("hepatic injury"),
        top_k=2,
        threshold=0.25,
    )
    assert len(fwd) >= 1
    assert fwd[0][0].chunk_id == "syn-liver-toxicity"

    isolated_store.add_chunk(
        chunk_id="syn-hepatic-injury",
        medicine_name="Paracetamol",
        source_name="IPC",
        source_url="https://example.org/ipc",
        jurisdiction="IN",
        section="SAFETY",
        text="Exceeding maximum daily dosage may precipitate acute hepatic injury.",
    )
    rev = isolated_store.search_hybrid(
        "liver toxicity",
        _compute_offline_embedding("liver toxicity"),
        top_k=2,
        threshold=0.25,
    )
    assert any(c.chunk_id == "syn-hepatic-injury" for c, _ in rev)
