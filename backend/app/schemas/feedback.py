"""Schemas for User Feedback and Scan Audit Telemetry (Kalvium: NoSQL CRUD operations)."""

from typing import Optional, Literal
from pydantic import BaseModel, Field


FeedbackCategory = Literal["accuracy", "speed", "monograph", "safety", "ui", "other"]
FeedbackStatus = Literal["pending", "reviewed", "resolved"]


class FeedbackCreate(BaseModel):
    """Payload for creating a new scan feedback document in MongoDB."""
    analysis_id: Optional[str] = Field(None, max_length=128, description="Optional ID of associated medicine scan")
    medicine_name: Optional[str] = Field(None, max_length=200, description="Name of medicine scanned")
    rating: int = Field(..., ge=1, le=5, description="User satisfaction rating between 1 and 5")
    comment: str = Field(..., min_length=2, max_length=1000, description="Feedback or clinical observation")
    category: FeedbackCategory = Field("accuracy", description="Feedback category: accuracy, speed, monograph, safety, ui, or other")


class FeedbackUpdate(BaseModel):
    """Payload for updating an existing feedback document in MongoDB."""
    rating: Optional[int] = Field(None, ge=1, le=5)
    comment: Optional[str] = Field(None, min_length=2, max_length=1000)
    category: Optional[FeedbackCategory] = None
    status: Optional[FeedbackStatus] = Field(None, description="Status: pending, reviewed, resolved")


class FeedbackResponse(BaseModel):
    """Structured response for MongoDB feedback document."""
    id: str = Field(..., description="MongoDB Document ID (_id hex string)")
    session_id: Optional[str] = Field(None, description="Owning caller session ID")
    analysis_id: Optional[str] = None
    medicine_name: Optional[str] = None
    rating: int
    comment: str
    category: str
    is_verified_by_pharmacist: bool = False
    status: str = "pending"
    created_at: str
    updated_at: str
