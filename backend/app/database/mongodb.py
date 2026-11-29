"""MongoDB NoSQL Client and Document Repository with durable SQL fallback.

Provides an asynchronous MongoDB collection adapter for Scan Feedback & Telemetry.
When MongoDB is offline or unreachable, persists durably to the SQL `feedback_records`
table via SQLAlchemy AsyncSession (falling back to in-memory store only if SQL tables
are not initialized in isolated unit tests).
"""

import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import delete as sql_delete, select

from app.core.config import settings
from app.database.session import async_session_factory
from app.models.feedback import FeedbackRecord

logger = logging.getLogger(__name__)


class MongoFeedbackRepository:
    """Encapsulates full CRUD operations for scan_feedback with Mongo + durable SQL fallback."""

    COLLECTION_NAME = "scan_feedback"

    def __init__(self):
        self._client = None
        self._db = None
        self._collection = None
        self._in_memory_store: Dict[str, Dict[str, Any]] = {}
        self._is_connected = False
        self._init_connection()

    def _init_connection(self):
        """Attempts asynchronous motor MongoDB connection; falls back gracefully."""
        if getattr(settings, "FEEDBACK_STORAGE_BACKEND", "auto").lower() in ("sql", "memory"):
            self._is_connected = False
            return
        try:
            from motor.motor_asyncio import AsyncIOMotorClient
            self._client = AsyncIOMotorClient(
                settings.MONGODB_URL,
                serverSelectionTimeoutMS=1000,
            )
            self._db = self._client[settings.MONGODB_DB_NAME]
            self._collection = self._db[self.COLLECTION_NAME]
            self._is_connected = True
            logger.info("MongoDB client initialized for database '%s'", settings.MONGODB_DB_NAME)
        except Exception as exc:
            logger.info("MongoDB client running in durable SQL fallback mode: %s", exc)
            self._is_connected = False

    @staticmethod
    def _record_to_dict(row: FeedbackRecord) -> Dict[str, Any]:
        return {
            "id": row.id,
            "session_id": row.session_id,
            "analysis_id": row.analysis_id,
            "medicine_name": row.medicine_name,
            "rating": row.rating,
            "comment": row.comment,
            "category": row.category,
            "is_verified_by_pharmacist": row.is_verified_by_pharmacist,
            "status": row.status,
            "created_at": row.created_at,
            "updated_at": row.updated_at,
        }

    # ─── 1. CREATE ────────────────────────────────────────────────────────────

    async def create(self, doc_data: Dict[str, Any]) -> Dict[str, Any]:
        """Creates a new feedback document in MongoDB or durable SQL fallback."""
        doc_id = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()

        document = {
            "_id": doc_id,
            **doc_data,
            "status": "pending",
            "created_at": now,
            "updated_at": now,
        }

        if self._is_connected and self._collection is not None:
            try:
                await self._collection.insert_one(document)
                logger.info("MongoDB: Created document with _id %s", doc_id)
                return self._format_doc(document)
            except Exception as e:
                logger.warning("MongoDB insert failed, using durable SQL fallback: %s", e)

        if getattr(settings, "FEEDBACK_STORAGE_BACKEND", "auto").lower() != "memory":
            try:
                async with async_session_factory() as session:
                    row = FeedbackRecord(
                        id=doc_id,
                        session_id=doc_data.get("session_id"),
                        analysis_id=doc_data.get("analysis_id"),
                        medicine_name=doc_data.get("medicine_name"),
                        rating=int(doc_data["rating"]),
                        comment=str(doc_data["comment"]),
                        category=str(doc_data.get("category") or "accuracy"),
                        is_verified_by_pharmacist=bool(doc_data.get("is_verified_by_pharmacist", False)),
                        status="pending",
                        created_at=now,
                        updated_at=now,
                    )
                    session.add(row)
                    await session.commit()
                    return self._record_to_dict(row)
            except Exception as sql_exc:
                logger.debug("SQL feedback create fallback to memory: %s", sql_exc)

        self._in_memory_store[doc_id] = document
        return self._format_doc(document)

    # ─── 2. READ ──────────────────────────────────────────────────────────────

    async def get_by_id(self, doc_id: str) -> Optional[Dict[str, Any]]:
        """Retrieves a single document by its ID."""
        if self._is_connected and self._collection is not None:
            try:
                doc = await self._collection.find_one({"_id": doc_id})
                if doc:
                    return self._format_doc(doc)
            except Exception as e:
                logger.warning("MongoDB find_one error: %s", e)

        if getattr(settings, "FEEDBACK_STORAGE_BACKEND", "auto").lower() != "memory":
            try:
                async with async_session_factory() as session:
                    row = await session.get(FeedbackRecord, doc_id)
                    if row:
                        return self._record_to_dict(row)
            except Exception as sql_exc:
                logger.debug("SQL feedback get_by_id fallback: %s", sql_exc)

        doc = self._in_memory_store.get(doc_id)
        return self._format_doc(doc) if doc else None

    async def list_all(
        self,
        category: Optional[str] = None,
        skip: int = 0,
        limit: int = 50,
        session_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Queries and lists documents with filtering and pagination."""
        query: Dict[str, Any] = {}
        if category:
            query["category"] = category
        if session_id is not None:
            query["session_id"] = session_id

        if self._is_connected and self._collection is not None:
            try:
                cursor = self._collection.find(query).skip(skip).limit(limit)
                docs = await cursor.to_list(length=limit)
                return [self._format_doc(d) for d in docs]
            except Exception as e:
                logger.warning("MongoDB find query failed: %s", e)

        if getattr(settings, "FEEDBACK_STORAGE_BACKEND", "auto").lower() != "memory":
            try:
                async with async_session_factory() as session:
                    stmt = select(FeedbackRecord)
                    if category:
                        stmt = stmt.where(FeedbackRecord.category == category)
                    if session_id is not None:
                        stmt = stmt.where(FeedbackRecord.session_id == session_id)
                    stmt = stmt.order_by(FeedbackRecord.created_at.desc()).offset(skip).limit(limit)
                    rows = (await session.execute(stmt)).scalars().all()
                    return [self._record_to_dict(r) for r in rows]
            except Exception as sql_exc:
                logger.debug("SQL feedback list_all fallback: %s", sql_exc)

        matched = [
            d for d in self._in_memory_store.values()
            if (not category or d.get("category") == category)
            and (session_id is None or d.get("session_id") == session_id)
        ]
        return [self._format_doc(d) for d in matched[skip : skip + limit]]

    # ─── 3. UPDATE ────────────────────────────────────────────────────────────

    async def update(self, doc_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """Updates fields of an existing document."""
        clean_updates = {k: v for k, v in updates.items() if v is not None}
        if not clean_updates:
            return await self.get_by_id(doc_id)

        clean_updates["updated_at"] = datetime.now(timezone.utc).isoformat()

        if self._is_connected and self._collection is not None:
            try:
                result = await self._collection.update_one(
                    {"_id": doc_id},
                    {"$set": clean_updates},
                )
                if result.matched_count > 0:
                    return await self.get_by_id(doc_id)
            except Exception as e:
                logger.warning("MongoDB update_one failed: %s", e)

        if getattr(settings, "FEEDBACK_STORAGE_BACKEND", "auto").lower() != "memory":
            try:
                async with async_session_factory() as session:
                    row = await session.get(FeedbackRecord, doc_id)
                    if row:
                        for k, v in clean_updates.items():
                            if hasattr(row, k) and k != "id":
                                setattr(row, k, v)
                        await session.commit()
                        return self._record_to_dict(row)
            except Exception as sql_exc:
                logger.debug("SQL feedback update fallback: %s", sql_exc)

        if doc_id in self._in_memory_store:
            self._in_memory_store[doc_id].update(clean_updates)
            return self._format_doc(self._in_memory_store[doc_id])

        return None

    # ─── 4. DELETE ────────────────────────────────────────────────────────────

    async def delete(self, doc_id: str) -> bool:
        """Deletes a document by ID."""
        if self._is_connected and self._collection is not None:
            try:
                result = await self._collection.delete_one({"_id": doc_id})
                if result.deleted_count > 0:
                    return True
            except Exception as e:
                logger.warning("MongoDB delete_one failed: %s", e)

        if getattr(settings, "FEEDBACK_STORAGE_BACKEND", "auto").lower() != "memory":
            try:
                async with async_session_factory() as session:
                    row = await session.get(FeedbackRecord, doc_id)
                    if row:
                        await session.delete(row)
                        await session.commit()
                        return True
            except Exception as sql_exc:
                logger.debug("SQL feedback delete fallback: %s", sql_exc)

        if doc_id in self._in_memory_store:
            del self._in_memory_store[doc_id]
            return True

        return False

    async def delete_by_session(self, session_id: str) -> int:
        """Deletes all feedback documents owned by session_id across active stores."""
        deleted_count = 0
        if self._is_connected and self._collection is not None:
            try:
                result = await self._collection.delete_many({"session_id": session_id})
                deleted_count += int(result.deleted_count or 0)
            except Exception as e:
                logger.warning("MongoDB delete_many error: %s", e)

        try:
            async with async_session_factory() as session:
                res = await session.execute(
                    sql_delete(FeedbackRecord).where(FeedbackRecord.session_id == session_id)
                )
                await session.commit()
                deleted_count += int(res.rowcount or 0)
        except Exception as sql_exc:
            logger.debug("SQL feedback delete_by_session skipped: %s", sql_exc)

        mem_keys = [k for k, v in self._in_memory_store.items() if v.get("session_id") == session_id]
        for k in mem_keys:
            del self._in_memory_store[k]
            deleted_count += 1

        return deleted_count

    def close(self) -> None:
        """Closes underlying Motor client if initialized."""
        if self._client is not None:
            try:
                self._client.close()
            except Exception:
                pass
            self._client = None

    @staticmethod
    def _format_doc(doc: Dict[str, Any]) -> Dict[str, Any]:
        """Maps internal MongoDB `_id` to public API `id` field."""
        formatted = dict(doc)
        if "_id" in formatted:
            formatted["id"] = str(formatted.pop("_id"))
        return formatted


# Singleton instance
mongo_feedback_repo = MongoFeedbackRepository()
