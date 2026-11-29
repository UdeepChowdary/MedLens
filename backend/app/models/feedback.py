"""SQLAlchemy ORM model providing durable relational persistence fallback for scan feedback."""

from datetime import datetime, timezone
from typing import Optional
import uuid

from sqlalchemy import Boolean, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.session import Base


class FeedbackRecord(Base):
    """Durable SQL-backed feedback record used when MongoDB is unavailable or unconfigured."""

    __tablename__ = "feedback_records"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    session_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True, index=True)
    analysis_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    medicine_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    rating: Mapped[int] = mapped_column(Integer, nullable=False)
    comment: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(50), default="accuracy", index=True)
    is_verified_by_pharmacist: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(50), default="pending")
    created_at: Mapped[str] = mapped_column(
        String(50), default=lambda: datetime.now(timezone.utc).isoformat()
    )
    updated_at: Mapped[str] = mapped_column(
        String(50), default=lambda: datetime.now(timezone.utc).isoformat()
    )
