"""Lightweight, in-memory Cosine Vector Store for Clinical Monographs (Kalvium: Week 4 RAG).

Implements:
1. Monograph passage chunking with section metadata.
2. Dual-mode embeddings: Gemini text-embedding-004 (online) or deterministic normalized n-gram hashing (offline).
3. Exact Cosine Similarity search with O(K * N) top-K priority ranking.
4. Minimal memory overhead (<2MB RAM) ensuring stability on Render 512MB tier.
"""

import math
import hashlib
from typing import List, Dict, Any, Tuple, Optional
from pydantic import BaseModel


class MonographChunk(BaseModel):
    """A discrete clinical monograph passage chunk with provenance metadata."""
    chunk_id: str
    medicine_name: str
    source_name: str
    jurisdiction: str
    section: str
    text: str
    embedding: List[float] = []


def _compute_offline_embedding(text: str, dim: int = 512) -> List[float]:
    """Computes deterministic, normalized float32 word and character n-gram frequency vector.

    Provides fast semantic proximity matching without requiring heavy external torch/transformer weights.
    """
    clean_text = text.lower().strip()
    words = clean_text.split()
    vector = [0.0] * dim

    # 1. Word token hashing with higher weight
    for w in words:
        w_clean = "".join(c for c in w if c.isalnum())
        if len(w_clean) >= 2:
            h = int(hashlib.md5(w_clean.encode("utf-8")).hexdigest(), 16) % dim
            vector[h] += 3.0

    # 2. Character trigram hashing for fuzzy/morphological matches
    for i in range(len(clean_text) - 2):
        trigram = clean_text[i:i+3]
        h = int(hashlib.md5(trigram.encode("utf-8")).hexdigest(), 16) % dim
        vector[h] += 1.0

    # L2 normalize vector
    norm = math.sqrt(sum(v * v for v in vector))
    if norm > 0.0:
        vector = [v / norm for v in vector]
    return vector


def cosine_similarity(v1: List[float], v2: List[float]) -> float:
    """Computes standard cosine similarity between two unit-normalized vectors: (u . v) / (||u|| * ||v||)."""
    if len(v1) != len(v2) or not v1:
        return 0.0
    dot_product = sum(a * b for a, b in zip(v1, v2))
    norm_a = math.sqrt(sum(a * a for a in v1))
    norm_b = math.sqrt(sum(b * b for b in v2))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return max(0.0, min(1.0, dot_product / (norm_a * norm_b)))


class ClinicalVectorStore:
    """In-memory Vector Store for clinical pharmaceutical monographs."""

    def __init__(self):
        self.chunks: List[MonographChunk] = []
        self._is_initialized = False

    def add_chunk(
        self,
        chunk_id: str,
        medicine_name: str,
        source_name: str,
        jurisdiction: str,
        section: str,
        text: str,
        embedding: Optional[List[float]] = None,
    ) -> MonographChunk:
        """Adds a chunk to the vector store with automatic embedding if omitted."""
        if not embedding:
            full_context = f"{medicine_name} {section} {text}"
            embedding = _compute_offline_embedding(full_context)

        chunk = MonographChunk(
            chunk_id=chunk_id,
            medicine_name=medicine_name,
            source_name=source_name,
            jurisdiction=jurisdiction,
            section=section,
            text=text.strip(),
            embedding=embedding,
        )
        self.chunks.append(chunk)
        return chunk

    def search(
        self,
        query_vector: List[float],
        top_k: int = 3,
        threshold: float = 0.1,
    ) -> List[Tuple[MonographChunk, float]]:
        """Searches vector store for closest monograph chunks via cosine similarity."""
        scored: List[Tuple[MonographChunk, float]] = []
        for chunk in self.chunks:
            sim = cosine_similarity(query_vector, chunk.embedding)
            if sim >= threshold:
                scored.append((chunk, sim))

        # Sort descending by cosine similarity score
        scored.sort(key=lambda x: x[1], reverse=True)
        return scored[:top_k]

    def embed_text(self, text: str, api_key: Optional[str] = None) -> List[float]:
        """Embeds text using Gemini text-embedding-004 if API key is present, else offline vectorizer."""
        if api_key and api_key.strip().startswith("AIzaSy"):
            try:
                from google import genai
                client = genai.Client(api_key=api_key.strip())
                response = client.models.embed_content(
                    model="text-embedding-004",
                    contents=text,
                )
                if response.embedding and response.embedding.values:
                    vec = list(response.embedding.values)
                    # Normalize
                    norm = math.sqrt(sum(v * v for v in vec))
                    return [v / norm for v in vec] if norm > 0 else vec
            except Exception:
                pass
        return _compute_offline_embedding(text)


# Global singleton instance
clinical_vector_store = ClinicalVectorStore()
