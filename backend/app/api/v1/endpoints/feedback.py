"""REST API endpoints for Scan Feedback & Telemetry (Kalvium: NoSQL CRUD operations Mongo)."""

from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.auth import get_current_session, verify_feedback_ownership
from app.core.rate_limit import rate_limit
from app.database.mongodb import mongo_feedback_repo
from app.schemas.feedback import FeedbackCreate, FeedbackResponse, FeedbackUpdate

router = APIRouter()
_feedback_rate_limit = Depends(rate_limit("feedback", "RATE_LIMIT_FEEDBACK_PER_MINUTE"))


@router.post(
    "",
    response_model=FeedbackResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[_feedback_rate_limit],
)
async def create_feedback(
    feedback: FeedbackCreate,
    session_id: str = Depends(get_current_session),
) -> FeedbackResponse:
    """Creates a new feedback document in MongoDB (CRUD: CREATE)."""
    payload = feedback.model_dump()
    payload["session_id"] = session_id
    doc = await mongo_feedback_repo.create(payload)
    return FeedbackResponse(**doc)


@router.get("", response_model=List[FeedbackResponse])
async def list_feedback(
    category: Optional[str] = Query(None, description="Filter by feedback category"),
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    session_id: str = Depends(get_current_session),
) -> List[FeedbackResponse]:
    """Queries feedback documents from MongoDB collection scoped to caller session (CRUD: READ)."""
    docs = await mongo_feedback_repo.list_all(
        category=category,
        skip=skip,
        limit=limit,
        session_id=session_id,
    )
    return [FeedbackResponse(**d) for d in docs]


@router.get("/{feedback_id}", response_model=FeedbackResponse)
async def get_feedback_by_id(
    feedback_id: str,
    session_id: str = Depends(get_current_session),
) -> FeedbackResponse:
    """Retrieves a single feedback document by MongoDB ID (CRUD: READ)."""
    doc = await mongo_feedback_repo.get_by_id(feedback_id)
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Feedback document with ID '{feedback_id}' not found in MongoDB collection.",
        )
    verify_feedback_ownership(doc, session_id)
    return FeedbackResponse(**doc)


@router.put("/{feedback_id}", response_model=FeedbackResponse, dependencies=[_feedback_rate_limit])
async def update_feedback(
    feedback_id: str,
    update_data: FeedbackUpdate,
    session_id: str = Depends(get_current_session),
) -> FeedbackResponse:
    """Updates fields of an existing feedback document in MongoDB (CRUD: UPDATE)."""
    existing = await mongo_feedback_repo.get_by_id(feedback_id)
    if not existing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Feedback document with ID '{feedback_id}' not found for update.",
        )
    verify_feedback_ownership(existing, session_id)
    doc = await mongo_feedback_repo.update(feedback_id, update_data.model_dump(exclude_unset=True))
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Feedback document with ID '{feedback_id}' not found for update.",
        )
    return FeedbackResponse(**doc)


@router.delete("/{feedback_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[_feedback_rate_limit])
async def delete_feedback(
    feedback_id: str,
    session_id: str = Depends(get_current_session),
):
    """Deletes a feedback document from MongoDB collection (CRUD: DELETE)."""
    existing = await mongo_feedback_repo.get_by_id(feedback_id)
    if not existing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Feedback document with ID '{feedback_id}' not found for deletion.",
        )
    verify_feedback_ownership(existing, session_id)
    deleted = await mongo_feedback_repo.delete(feedback_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Feedback document with ID '{feedback_id}' not found for deletion.",
        )
    return None
