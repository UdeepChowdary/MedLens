"""REST API endpoints for Scan Feedback & Telemetry (Kalvium: NoSQL CRUD operations Mongo)."""

from typing import List, Optional
from fastapi import APIRouter, HTTPException, Query, status

from app.database.mongodb import mongo_feedback_repo
from app.schemas.feedback import FeedbackCreate, FeedbackResponse, FeedbackUpdate

router = APIRouter()


@router.post("", response_model=FeedbackResponse, status_code=status.HTTP_201_CREATED)
async def create_feedback(feedback: FeedbackCreate) -> FeedbackResponse:
    """Creates a new feedback document in MongoDB (CRUD: CREATE)."""
    doc = await mongo_feedback_repo.create(feedback.model_dump())
    return FeedbackResponse(**doc)


@router.get("", response_model=List[FeedbackResponse])
async def list_feedback(
    category: Optional[str] = Query(None, description="Filter by feedback category"),
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
) -> List[FeedbackResponse]:
    """Queries feedback documents from MongoDB collection (CRUD: READ)."""
    docs = await mongo_feedback_repo.list_all(category=category, skip=skip, limit=limit)
    return [FeedbackResponse(**d) for d in docs]


@router.get("/{feedback_id}", response_model=FeedbackResponse)
async def get_feedback_by_id(feedback_id: str) -> FeedbackResponse:
    """Retrieves a single feedback document by MongoDB ID (CRUD: READ)."""
    doc = await mongo_feedback_repo.get_by_id(feedback_id)
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Feedback document with ID '{feedback_id}' not found in MongoDB collection.",
        )
    return FeedbackResponse(**doc)


@router.put("/{feedback_id}", response_model=FeedbackResponse)
async def update_feedback(
    feedback_id: str,
    update_data: FeedbackUpdate,
) -> FeedbackResponse:
    """Updates fields of an existing feedback document in MongoDB (CRUD: UPDATE)."""
    doc = await mongo_feedback_repo.update(feedback_id, update_data.model_dump(exclude_unset=True))
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Feedback document with ID '{feedback_id}' not found for update.",
        )
    return FeedbackResponse(**doc)


@router.delete("/{feedback_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_feedback(feedback_id: str):
    """Deletes a feedback document from MongoDB collection (CRUD: DELETE)."""
    deleted = await mongo_feedback_repo.delete(feedback_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Feedback document with ID '{feedback_id}' not found for deletion.",
        )
    return None
