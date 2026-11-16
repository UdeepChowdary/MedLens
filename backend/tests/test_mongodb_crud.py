"""Unit tests for MongoDB NoSQL CRUD operations (Kalvium: CRUD operations Mongo)."""

import pytest
from httpx import AsyncClient, ASGITransport
from app.main import create_application
from app.database.mongodb import MongoFeedbackRepository


@pytest.mark.asyncio
async def test_mongo_crud_lifecycle_direct():
    """Tests all 4 CRUD operations directly against the MongoDB repository."""
    repo = MongoFeedbackRepository()

    # 1. CREATE
    payload = {
        "analysis_id": "test-analysis-123",
        "medicine_name": "Paracetamol 500mg",
        "rating": 5,
        "comment": "Accurate detection of active pharmaceutical salt.",
        "category": "accuracy",
        "is_verified_by_pharmacist": True,
    }
    created = await repo.create(payload)
    assert created["id"] is not None
    assert created["rating"] == 5
    assert created["status"] == "pending"
    doc_id = created["id"]

    # 2. READ (Single & List)
    fetched = await repo.get_by_id(doc_id)
    assert fetched is not None
    assert fetched["id"] == doc_id
    assert fetched["medicine_name"] == "Paracetamol 500mg"

    all_docs = await repo.list_all(category="accuracy")
    assert any(d["id"] == doc_id for d in all_docs)

    # 3. UPDATE
    updated = await repo.update(doc_id, {"rating": 4, "status": "reviewed"})
    assert updated is not None
    assert updated["rating"] == 4
    assert updated["status"] == "reviewed"

    # 4. DELETE
    deleted = await repo.delete(doc_id)
    assert deleted is True

    # Verify document is gone
    post_delete = await repo.get_by_id(doc_id)
    assert post_delete is None


@pytest.mark.asyncio
async def test_feedback_api_endpoints():
    """Tests the REST API endpoints exercising MongoDB CRUD operations."""
    app = create_application()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. CREATE
        create_res = await client.post(
            "/api/v1/feedback",
            json={
                "medicine_name": "Amoxicillin 250mg",
                "rating": 5,
                "comment": "Quick OCR parsing of blister pack.",
                "category": "speed",
            },
        )
        assert create_res.status_code == 201
        data = create_res.json()
        doc_id = data["id"]
        assert data["rating"] == 5

        # 2. READ (List & Detail)
        list_res = await client.get("/api/v1/feedback")
        assert list_res.status_code == 200
        assert len(list_res.json()) >= 1

        detail_res = await client.get(f"/api/v1/feedback/{doc_id}")
        assert detail_res.status_code == 200
        assert detail_res.json()["medicine_name"] == "Amoxicillin 250mg"

        # 3. UPDATE
        update_res = await client.put(
            f"/api/v1/feedback/{doc_id}",
            json={"rating": 4, "status": "resolved"},
        )
        assert update_res.status_code == 200
        assert update_res.json()["status"] == "resolved"

        # 4. DELETE
        del_res = await client.delete(f"/api/v1/feedback/{doc_id}")
        assert del_res.status_code == 204

        # Verify 404 on deleted
        not_found = await client.get(f"/api/v1/feedback/{doc_id}")
        assert not_found.status_code == 404
