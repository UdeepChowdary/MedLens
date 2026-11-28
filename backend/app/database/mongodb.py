"""MongoDB NoSQL Client and Document Repository (Kalvium: CRUD operations Mongo).

Provides an asynchronous MongoDB collection adapter for Scan Feedback & Telemetry.
Includes graceful fallback so that if MongoDB server is offline or unreachable,
in-memory document store handles operations cleanly without blocking the application.
"""

import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from app.core.config import settings

logger = logging.getLogger(__name__)


class MongoFeedbackRepository:
    """Encapsulates full NoSQL CRUD operations for MongoDB 'scan_feedback' collection."""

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
            logger.info("MongoDB client running in local resilient mode: %s", exc)
            self._is_connected = False

    # ─── 1. CREATE (Mongo insert_one) ─────────────────────────────────────────

    async def create(self, doc_data: Dict[str, Any]) -> Dict[str, Any]:
        """Creates a new feedback document in MongoDB (CRUD: CREATE)."""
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
                logger.warning("MongoDB insert failed, storing in memory fallback: %s", e)

        # Resilient in-memory fallback
        self._in_memory_store[doc_id] = document
        return self._format_doc(document)

    # ─── 2. READ (Mongo find_one / find) ──────────────────────────────────────

    async def get_by_id(self, doc_id: str) -> Optional[Dict[str, Any]]:
        """Retrieves a single document by its ID (CRUD: READ)."""
        if self._is_connected and self._collection is not None:
            try:
                doc = await self._collection.find_one({"_id": doc_id})
                if doc:
                    return self._format_doc(doc)
            except Exception as e:
                logger.warning("MongoDB find_one error: %s", e)

        # Fallback store
        doc = self._in_memory_store.get(doc_id)
        return self._format_doc(doc) if doc else None

    async def list_all(
        self,
        category: Optional[str] = None,
        skip: int = 0,
        limit: int = 50,
        session_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Queries and lists documents with filtering and pagination (CRUD: READ)."""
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

        # Fallback store
        matched = [
            d for d in self._in_memory_store.values()
            if (not category or d.get("category") == category)
            and (session_id is None or d.get("session_id") == session_id)
        ]
        return [self._format_doc(d) for d in matched[skip : skip + limit]]

    # ─── 3. UPDATE (Mongo update_one) ─────────────────────────────────────────

    async def update(self, doc_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """Updates fields of an existing document in MongoDB (CRUD: UPDATE)."""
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

        # Fallback store
        if doc_id in self._in_memory_store:
            self._in_memory_store[doc_id].update(clean_updates)
            return self._format_doc(self._in_memory_store[doc_id])

        return None

    # ─── 4. DELETE (Mongo delete_one) ─────────────────────────────────────────

    async def delete(self, doc_id: str) -> bool:
        """Deletes a document from MongoDB collection (CRUD: DELETE)."""
        if self._is_connected and self._collection is not None:
            try:
                result = await self._collection.delete_one({"_id": doc_id})
                if result.deleted_count > 0:
                    return True
            except Exception as e:
                logger.warning("MongoDB delete_one failed: %s", e)

        # Fallback store
        if doc_id in self._in_memory_store:
            del self._in_memory_store[doc_id]
            return True

        return False

    @staticmethod
    def _format_doc(doc: Dict[str, Any]) -> Dict[str, Any]:
        """Maps internal MongoDB `_id` to public API `id` field."""
        formatted = dict(doc)
        if "_id" in formatted:
            formatted["id"] = str(formatted.pop("_id"))
        return formatted

    def close(self) -> None:
        """Closes underlying Motor MongoClient resources cleanly on shutdown."""
        if self._client is not None:
            try:
                self._client.close()
            except Exception:
                pass
            self._client = None
            self._db = None
            self._collection = None
            self._is_connected = False


# Singleton instance
mongo_feedback_repo = MongoFeedbackRepository()
