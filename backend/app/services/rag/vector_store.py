"""Lightweight, in-memory Cosine Vector Store for Clinical Monographs (Kalvium: Week 4 RAG).

Implements:
1. Monograph passage chunking with section metadata.
2. Dual-mode embeddings: Gemini text-embedding-004 (online) or deterministic normalized n-gram hashing (offline).
3. Exact Cosine Similarity search with O(K * N) top-K priority ranking.
4. Minimal memory overhead (<2MB RAM) ensuring stability on Render 512MB tier.
"""

import hashlib
import json
import logging
import math
import threading
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

logger = logging.getLogger(__name__)


class MonographChunk(BaseModel):
    """A discrete clinical monograph passage chunk with provenance metadata."""
    chunk_id: str
    medicine_name: str
    source_name: str
    source_url: Optional[str] = None
    jurisdiction: str
    section: str
    text: str
    embedding: List[float] = []
    online_embedding: Optional[List[float]] = None


def _l2_normalize(vec: List[float]) -> List[float]:
    """Normalizes a vector to unit L2 length."""
    norm = math.sqrt(sum(v * v for v in vec))
    return [v / norm for v in vec] if norm > 0.0 else list(vec)


def _extract_embedding_values(response: Any) -> Optional[List[float]]:
    """Extracts and L2-normalizes embedding values from google.genai embed_content responses."""
    single = getattr(response, "embedding", None)
    if single is not None and getattr(single, "values", None):
        return _l2_normalize([float(v) for v in single.values])
    batch = getattr(response, "embeddings", None)
    if batch and len(batch) > 0 and getattr(batch[0], "values", None):
        return _l2_normalize([float(v) for v in batch[0].values])
    return None


_OFFLINE_STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
    "can", "may", "use", "used", "into", "such", "more", "than", "any", "not",
    "what", "when", "how", "why", "who", "all", "have", "has", "been", "being",
}


def _compute_offline_embedding(text: str, dim: int = 512) -> List[float]:
    """Computes deterministic, normalized float32 word and character n-gram frequency vector.

    Provides fast semantic proximity matching without requiring heavy external torch/transformer weights.
    """
    clean_text = text.lower().strip()
    words = clean_text.split()
    vector = [0.0] * dim

    # 1. Word token hashing with stopword pruning
    for w in words:
        w_clean = "".join(c for c in w if c.isalnum())
        if len(w_clean) >= 2 and w_clean not in _OFFLINE_STOPWORDS:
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
        self._chunk_index: Dict[str, int] = {}
        self._is_initialized = False
        self._db_synced = False
        self._embed_lock = threading.Lock()

    @staticmethod
    def _content_hash(medicine_name: str, section: str, text: str) -> str:
        raw = f"{medicine_name}|{section}|{text.strip()}"
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()

    def add_chunk(
        self,
        chunk_id: str,
        medicine_name: str,
        source_name: str,
        jurisdiction: str,
        section: str,
        text: str,
        embedding: Optional[List[float]] = None,
        online_embedding: Optional[List[float]] = None,
        source_url: Optional[str] = None,
    ) -> MonographChunk:
        """Adds or updates a chunk in the vector store with automatic offline embedding if omitted."""
        clean_text = text.strip()
        if not embedding:
            full_context = f"{medicine_name} {medicine_name} {medicine_name} {section} {clean_text}"
            embedding = _compute_offline_embedding(full_context)
        else:
            embedding = _l2_normalize(embedding)

        normalized_online = _l2_normalize(online_embedding) if online_embedding else None

        with self._embed_lock:
            existing_idx = self._chunk_index.get(chunk_id)
            if existing_idx is not None and existing_idx < len(self.chunks):
                existing = self.chunks[existing_idx]
                if normalized_online is None and self._content_hash(existing.medicine_name, existing.section, existing.text) == self._content_hash(medicine_name, section, clean_text):
                    normalized_online = existing.online_embedding
                chunk = MonographChunk(
                    chunk_id=chunk_id,
                    medicine_name=medicine_name,
                    source_name=source_name,
                    source_url=source_url,
                    jurisdiction=jurisdiction,
                    section=section,
                    text=clean_text,
                    embedding=embedding,
                    online_embedding=normalized_online,
                )
                self.chunks[existing_idx] = chunk
                return chunk

            chunk = MonographChunk(
                chunk_id=chunk_id,
                medicine_name=medicine_name,
                source_name=source_name,
                source_url=source_url,
                jurisdiction=jurisdiction,
                section=section,
                text=clean_text,
                embedding=embedding,
                online_embedding=normalized_online,
            )
            self._chunk_index[chunk_id] = len(self.chunks)
            self.chunks.append(chunk)
            return chunk

    @staticmethod
    def _select_chunk_vector(chunk: MonographChunk, target_dim: int) -> Optional[List[float]]:
        """Selects the chunk vector matching target_dim so online/offline spaces never collide."""
        if chunk.online_embedding and len(chunk.online_embedding) == target_dim:
            return chunk.online_embedding
        if chunk.embedding and len(chunk.embedding) == target_dim:
            return chunk.embedding
        return None

    def has_matching_dimension(self, target_dim: int) -> bool:
        """Returns True if at least one stored chunk has a vector matching target_dim."""
        return any(self._select_chunk_vector(chunk, target_dim) is not None for chunk in self.chunks)

    def has_all_matching_dimension(self, target_dim: int) -> bool:
        """Returns True if the store is non-empty and every chunk has a vector matching target_dim."""
        return bool(self.chunks) and all(
            self._select_chunk_vector(chunk, target_dim) is not None for chunk in self.chunks
        )

    def search(
        self,
        query_vector: List[float],
        top_k: int = 3,
        threshold: float = 0.1,
    ) -> List[Tuple[MonographChunk, float]]:
        """Searches vector store for closest monograph chunks matching query_vector's dimension."""
        target_dim = len(query_vector)
        if target_dim == 0:
            return []

        scored: List[Tuple[MonographChunk, float]] = []
        for chunk in self.chunks:
            chunk_vec = self._select_chunk_vector(chunk, target_dim)
            if chunk_vec is None or len(chunk_vec) != target_dim:
                continue
            sim = cosine_similarity(query_vector, chunk_vec)
            if sim >= threshold:
                scored.append((chunk, sim))

        # Sort descending by cosine similarity score
        scored.sort(key=lambda x: x[1], reverse=True)
        return scored[:top_k]

    def ensure_online_embeddings(self, api_key: Optional[str] = None) -> int:
        """Lazily populates unit-normalized Gemini text-embedding-004 vectors on chunks."""
        if not (api_key and api_key.strip().startswith("AIzaSy")):
            return sum(1 for c in self.chunks if c.online_embedding)

        with self._embed_lock:
            missing = [c for c in self.chunks if not c.online_embedding]
            if not missing:
                return len(self.chunks)

            try:
                from google import genai
                client = genai.Client(api_key=api_key.strip())
            except Exception as exc:
                logger.warning("Failed to initialize Gemini client for chunk embeddings: %s", exc)
                return sum(1 for c in self.chunks if c.online_embedding)

            for chunk in missing:
                try:
                    full_context = f"{chunk.medicine_name} {chunk.section} {chunk.text}"
                    response = client.models.embed_content(
                        model="text-embedding-004",
                        contents=full_context,
                    )
                    vec = _extract_embedding_values(response)
                    if vec:
                        chunk.online_embedding = vec
                except Exception as exc:
                    logger.warning("Online embedding failed for chunk %s: %s", chunk.chunk_id, exc)

            return sum(1 for c in self.chunks if c.online_embedding)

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
                vec = _extract_embedding_values(response)
                if vec:
                    return vec
            except Exception as exc:
                logger.warning("Gemini query embedding failed; falling back to offline vector: %s", exc)
        return _compute_offline_embedding(text)

    async def sync_from_db(self, session: AsyncSession, force: bool = False) -> int:
        """Indexes all Product, Ingredient (with aliases), ClinicalInformation, and DrugInteraction rows."""
        if self._db_synced and not force:
            return len(self.chunks)

        from app.models.product import Product, ProductIngredient, Ingredient
        from app.models.clinical import ClinicalInformation, DrugInteraction

        cached_by_id: Dict[str, Any] = {}
        try:
            from app.models.embedding import MonographEmbedding
            emb_res = await session.execute(select(MonographEmbedding))
            for row in emb_res.scalars().all():
                cached_by_id[row.chunk_id] = row
        except Exception:
            pass

        def _cached_vectors(cid: str, med: str, sec: str, txt: str) -> Tuple[Optional[List[float]], Optional[List[float]]]:
            row = cached_by_id.get(cid)
            if not row or row.content_hash != self._content_hash(med, sec, txt):
                return None, None
            v512 = json.loads(row.embedding_512_json) if row.embedding_512_json else None
            v768 = json.loads(row.embedding_768_json) if row.embedding_768_json else None
            return v512, v768

        # 1. Index Ingredients + Aliases (synonym expansion)
        ing_map: Dict[str, Ingredient] = {}
        ing_res = await session.execute(select(Ingredient).options(selectinload(Ingredient.aliases)))
        for ing in ing_res.scalars().all():
            ing_map[ing.id] = ing
            aliases_str = ", ".join(a.alias_text for a in ing.aliases[:10])
            text_parts = [
                f"{ing.preferred_name} ({ing.drug_class}).",
                ing.description or "",
                f"Mechanism: {ing.standard_mechanism}." if ing.standard_mechanism else "",
                f"Max daily dose: {ing.max_daily_dose_mg:g} mg." if ing.max_daily_dose_mg else "",
                f"Synonyms / salts: {aliases_str}." if aliases_str else "",
            ]
            body = " ".join(p for p in text_parts if p).strip()
            cid = f"db-ing-{ing.id}"
            v512, v768 = _cached_vectors(cid, ing.preferred_name, "INGREDIENT MONOGRAPH", body)
            self.add_chunk(
                chunk_id=cid,
                medicine_name=ing.preferred_name,
                source_name="MedLens Canonical Monograph Catalog",
                jurisdiction="GLOBAL / IN",
                section="INGREDIENT MONOGRAPH",
                text=body,
                embedding=v512,
                online_embedding=v768,
            )

        # 2. Index Commercial Products + Compositions
        prod_map: Dict[str, Product] = {}
        prod_res = await session.execute(
            select(Product).options(selectinload(Product.compositions).selectinload(ProductIngredient.ingredient))
        )
        for prod in prod_res.scalars().all():
            prod_map[prod.id] = prod
            comps = []
            syn_list = []
            for c in prod.compositions:
                cname = c.ingredient.preferred_name if c.ingredient else c.raw_label_text
                strength = f"{c.strength_numeric:g} {c.strength_unit}".strip() if c.strength_numeric else c.raw_label_text
                comps.append(f"{cname} ({strength})")
                if c.ingredient and c.ingredient.aliases:
                    syn_list.extend(a.alias_text for a in c.ingredient.aliases[:4])
            comp_str = ", ".join(comps) or "Formulation on file"
            syn_note = f" Aliases: {', '.join(dict.fromkeys(syn_list))}." if syn_list else ""
            body = (
                f"{prod.brand_name} ({prod.dosage_form}, {prod.manufacturer or 'Registered Manufacturer'}, "
                f"{prod.country_code}) contains: {comp_str}.{syn_note}"
            )
            cid = f"db-prod-{prod.id}"
            v512, v768 = _cached_vectors(cid, prod.brand_name, "PRODUCT FORMULATION", body)
            self.add_chunk(
                chunk_id=cid,
                medicine_name=prod.brand_name,
                source_name="MedLens Verified Product Catalog",
                jurisdiction=prod.country_code or "IN",
                section="PRODUCT FORMULATION",
                text=body,
                embedding=v512,
                online_embedding=v768,
            )

        # 3. Index ClinicalInformation claims grouped by (subject_id, category)
        claims_res = await session.execute(select(ClinicalInformation).options(selectinload(ClinicalInformation.source)))
        grouped: Dict[Tuple[str, str, str], List[ClinicalInformation]] = {}
        for cl in claims_res.scalars().all():
            grouped.setdefault((cl.subject_type, cl.subject_id, cl.category), []).append(cl)

        for (stype, sid, cat), claims in grouped.items():
            subject_name = (
                prod_map[sid].brand_name if stype == "product" and sid in prod_map
                else (ing_map[sid].preferred_name if sid in ing_map else sid)
            )
            src = claims[0].source
            src_name = src.source_name if src else "Clinical Regulatory Monograph"
            jurisdiction = src.jurisdiction if src else "GLOBAL"
            section_name = cat.upper().replace("_", " ")
            body = " ".join(c.claim_text for c in claims)
            cid = f"db-claim-{stype}-{sid}-{cat}"
            v512, v768 = _cached_vectors(cid, subject_name, section_name, body)
            self.add_chunk(
                chunk_id=cid,
                medicine_name=subject_name,
                source_name=src_name,
                jurisdiction=jurisdiction,
                section=section_name,
                text=body,
                embedding=v512,
                online_embedding=v768,
            )

        # 4. Index DrugInteraction pairs
        inter_res = await session.execute(select(DrugInteraction).options(selectinload(DrugInteraction.source)))
        for inter in inter_res.scalars().all():
            name_a = ing_map[inter.ingredient_a_id].preferred_name if inter.ingredient_a_id in ing_map else inter.ingredient_a_id
            name_b = ing_map[inter.ingredient_b_id].preferred_name if inter.ingredient_b_id in ing_map else inter.ingredient_b_id
            med_label = f"{name_a} + {name_b}"
            src_name = inter.source.source_name if inter.source else "MedLens Interaction Monograph"
            jurisdiction = inter.source.jurisdiction if inter.source else "GLOBAL"
            body = f"Interaction ({inter.severity.upper()}) between {name_a} and {name_b}: {inter.clinical_effect}"
            cid = f"db-inter-{inter.id}"
            v512, v768 = _cached_vectors(cid, med_label, "DRUG INTERACTION", body)
            self.add_chunk(
                chunk_id=cid,
                medicine_name=med_label,
                source_name=src_name,
                jurisdiction=jurisdiction,
                section="DRUG INTERACTION",
                text=body,
                embedding=v512,
                online_embedding=v768,
            )

        self._db_synced = True
        return len(self.chunks)

    async def persist_online_embeddings(self, session: AsyncSession) -> int:
        """Persists newly computed 768d online embeddings to monograph_embeddings table."""
        try:
            from app.models.embedding import MonographEmbedding
            now = datetime.now(timezone.utc).isoformat()
            persisted = 0
            for chunk in list(self.chunks):
                if not chunk.online_embedding:
                    continue
                c_hash = self._content_hash(chunk.medicine_name, chunk.section, chunk.text)
                existing = await session.get(MonographEmbedding, chunk.chunk_id)
                if existing and existing.content_hash == c_hash and existing.embedding_768_json:
                    continue
                if existing:
                    existing.content_hash = c_hash
                    existing.embedding_512_json = json.dumps(chunk.embedding) if chunk.embedding else None
                    existing.embedding_768_json = json.dumps(chunk.online_embedding)
                    existing.updated_at = now
                else:
                    session.add(
                        MonographEmbedding(
                            chunk_id=chunk.chunk_id,
                            content_hash=c_hash,
                            embedding_512_json=json.dumps(chunk.embedding) if chunk.embedding else None,
                            embedding_768_json=json.dumps(chunk.online_embedding),
                            updated_at=now,
                        )
                    )
                persisted += 1
            if persisted > 0:
                await session.commit()
            return persisted
        except Exception as exc:
            logger.debug("Skipping persistent embedding write: %s", exc)
            return 0


# Global singleton instance
clinical_vector_store = ClinicalVectorStore()
