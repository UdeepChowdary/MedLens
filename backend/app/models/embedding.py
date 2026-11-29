"""SQLAlchemy ORM model for persistent RAG monograph vector embeddings."""

from datetime import datetime, timezone
from typing import Optional
from sqlalchemy import String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.session import Base


class MonographEmbedding(Base):
    """Persists offline (512d) and online (768d) L2-normalized chunk embeddings across restarts."""

    __tablename__ = "monograph_embeddings"

    chunk_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    embedding_512_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    embedding_768_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    updated_at: Mapped[str] = mapped_column(
        String(50),
        default=lambda: datetime.now(timezone.utc).isoformat(),
    )
