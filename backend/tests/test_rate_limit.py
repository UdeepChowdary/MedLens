"""Unit and integration tests for lightweight in-memory sliding-window rate limiting."""

import asyncio
import pytest
from fastapi.testclient import TestClient

from app.core import rate_limit as rate_limit_module
from app.core.config import settings
from app.core.rate_limit import RedisSlidingWindowBackend, SlidingWindowRateLimiter


def test_sliding_window_limiter_enforcement_and_expiry(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verifies SlidingWindowRateLimiter allows up to limit, returns retry_after, and resets after window."""
    clock = [1000.0]
    monkeypatch.setattr(rate_limit_module.time, "monotonic", lambda: clock[0])

    limiter = SlidingWindowRateLimiter(window_seconds=60.0, max_buckets=100)

    allowed_1, rem_1, retry_1 = limiter.check("analyses:1.2.3.4", limit=2)
    assert (allowed_1, rem_1, retry_1) == (True, 1, 0)

    clock[0] += 10.0
    allowed_2, rem_2, retry_2 = limiter.check("analyses:1.2.3.4", limit=2)
    assert (allowed_2, rem_2, retry_2) == (True, 0, 0)

    clock[0] += 5.0
    allowed_3, rem_3, retry_3 = limiter.check("analyses:1.2.3.4", limit=2)
    assert allowed_3 is False
    assert rem_3 == 0
    assert retry_3 == 45  # 60 - (1015 - 1000)

    # Advance past the first timestamp (1000.0) while 1010.0 is still in window -> 1 slot freed, now full again
    clock[0] = 1061.0
    allowed_4, rem_4, retry_4 = limiter.check("analyses:1.2.3.4", limit=2)
    assert (allowed_4, rem_4, retry_4) == (True, 0, 0)

    # Advance past 1010.0 + 60s as well -> 1061.0 also expired if >= 1121.0; at 1071.0 only 1061.0 remains
    clock[0] = 1071.0
    allowed_5, rem_5, retry_5 = limiter.check("analyses:1.2.3.4", limit=2)
    assert (allowed_5, rem_5, retry_5) == (True, 0, 0)

    # Advance past all previous timestamps -> full capacity restored (remaining = limit - 1)
    clock[0] = 1132.0
    allowed_6, rem_6, retry_6 = limiter.check("analyses:1.2.3.4", limit=2)
    assert (allowed_6, rem_6, retry_6) == (True, 1, 0)


def test_sliding_window_limiter_bounded_memory_and_pruning(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verifies stale bucket pruning and max_buckets cap keep memory bounded."""
    clock = [100.0]
    monkeypatch.setattr(rate_limit_module.time, "monotonic", lambda: clock[0])

    limiter = SlidingWindowRateLimiter(window_seconds=60.0, max_buckets=3)
    limiter.check("b:ip1", limit=5)
    limiter.check("b:ip2", limit=5)
    limiter.check("b:ip3", limit=5)
    assert len(limiter._buckets) == 3

    # Adding a 4th key within window evicts oldest to respect max_buckets=3
    limiter.check("b:ip4", limit=5)
    assert len(limiter._buckets) == 3
    assert "b:ip1" not in limiter._buckets

    # Advancing past window prunes all expired buckets on next check
    clock[0] = 200.0
    limiter.check("b:ip5", limit=5)
    assert list(limiter._buckets.keys()) == ["b:ip5"]

    limiter.reset()
    assert len(limiter._buckets) == 0


def test_analyses_rate_limit_429_and_bucket_isolation(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verifies 429 ErrorResponse + headers on analyses bucket without affecting AI or feedback buckets."""
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    monkeypatch.setattr(settings, "RATE_LIMIT_ANALYSES_PER_MINUTE", 2)
    monkeypatch.setattr(settings, "RATE_LIMIT_AI_PER_MINUTE", 5)
    monkeypatch.setattr(settings, "RATE_LIMIT_FEEDBACK_PER_MINUTE", 5)

    r1 = client.post("/api/v1/analyses/text", json={"query": "Dolo 650"})
    assert r1.status_code == 201
    assert r1.headers.get("x-ratelimit-limit") == "2"
    assert r1.headers.get("x-ratelimit-remaining") == "1"

    r2 = client.post("/api/v1/analyses/text", json={"query": "Pan 40"})
    assert r2.status_code == 201
    assert r2.headers.get("x-ratelimit-limit") == "2"
    assert r2.headers.get("x-ratelimit-remaining") == "0"

    # Spoofing X-Forwarded-For must NOT bypass the peer IP limit
    r3 = client.post(
        "/api/v1/analyses/text",
        json={"query": "Telma 40"},
        headers={"X-Forwarded-For": "203.0.113.99"},
    )
    assert r3.status_code == 429
    body = r3.json()
    assert body["error_code"] == "ERR_RATE_LIMIT_EXCEEDED"
    assert "Rate limit exceeded" in body["message"]
    assert body["details"]["bucket"] == "analyses"
    assert "timestamp" in body
    assert int(r3.headers["retry-after"]) >= 1
    assert r3.headers.get("x-ratelimit-limit") == "2"
    assert r3.headers.get("x-ratelimit-remaining") == "0"

    # Bucket isolation: AI and feedback buckets remain unaffected
    ai_res = client.post(
        "/api/v1/personalize",
        json={"product_name": "Dolo 650", "active_ingredients": ["Paracetamol"]},
    )
    assert ai_res.status_code == 200
    assert ai_res.headers.get("x-ratelimit-limit") == "5"
    assert ai_res.headers.get("x-ratelimit-remaining") == "4"

    fb_res = client.post(
        "/api/v1/feedback",
        json={"medicine_name": "Dolo 650", "rating": 5, "comment": "Works well."},
    )
    assert fb_res.status_code == 201
    assert fb_res.headers.get("x-ratelimit-limit") == "5"
    assert fb_res.headers.get("x-ratelimit-remaining") == "4"


def test_ai_and_feedback_rate_limits_enforced(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verifies AI endpoints share the 'ai' bucket and feedback mutations share the 'feedback' bucket."""
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    monkeypatch.setattr(settings, "RATE_LIMIT_AI_PER_MINUTE", 2)
    monkeypatch.setattr(settings, "RATE_LIMIT_FEEDBACK_PER_MINUTE", 2)

    ai_1 = client.post(
        "/api/v1/personalize",
        json={"product_name": "Dolo 650", "active_ingredients": ["Paracetamol"]},
    )
    assert ai_1.status_code == 200

    ai_2 = client.post(
        "/api/v1/personalize/rag/query",
        json={"query": "Paracetamol dose", "top_k": 1},
    )
    assert ai_2.status_code == 200

    ai_3 = client.post(
        "/api/v1/personalize/agent/query",
        json={"user_query": "What is in Dolo 650?"},
    )
    assert ai_3.status_code == 429
    assert ai_3.json()["error_code"] == "ERR_RATE_LIMIT_EXCEEDED"
    assert ai_3.json()["details"]["bucket"] == "ai"
    assert int(ai_3.headers["retry-after"]) >= 1

    fb_1 = client.post(
        "/api/v1/feedback",
        json={"medicine_name": "Pan 40", "rating": 4, "comment": "Good extraction."},
    )
    assert fb_1.status_code == 201
    fb_id = fb_1.json()["id"]

    fb_2 = client.put(f"/api/v1/feedback/{fb_id}", json={"rating": 5})
    assert fb_2.status_code == 200

    fb_3 = client.delete(f"/api/v1/feedback/{fb_id}")
    assert fb_3.status_code == 429
    assert fb_3.json()["error_code"] == "ERR_RATE_LIMIT_EXCEEDED"
    assert fb_3.json()["details"]["bucket"] == "feedback"


def test_rate_limit_disabled_flag(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """Verifies RATE_LIMIT_ENABLED=False bypasses rate limiting cleanly."""
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", False)
    monkeypatch.setattr(settings, "RATE_LIMIT_ANALYSES_PER_MINUTE", 1)

    for _ in range(3):
        res = client.post("/api/v1/analyses/text", json={"query": "Dolo 650"})
        assert res.status_code == 201


def test_streaming_endpoint_includes_rate_limit_headers_and_429(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verifies StreamingResponse endpoint returns X-RateLimit-* headers on 200 and 429 on excess."""
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    monkeypatch.setattr(settings, "RATE_LIMIT_AI_PER_MINUTE", 1)

    payload = {
        "product_name": "Dolo 650",
        "active_ingredients": ["Paracetamol"],
        "dosages": ["650 mg"],
        "user_question": "Can I take this after meals?",
    }

    res_1 = client.post("/api/v1/personalize/chat/stream", json=payload)
    assert res_1.status_code == 200
    assert res_1.headers.get("x-ratelimit-limit") == "1"
    assert res_1.headers.get("x-ratelimit-remaining") == "0"

    res_2 = client.post("/api/v1/personalize/chat/stream", json=payload)
    assert res_2.status_code == 429
    assert res_2.json()["error_code"] == "ERR_RATE_LIMIT_EXCEEDED"
    assert int(res_2.headers["retry-after"]) >= 1
    assert res_2.headers.get("x-ratelimit-limit") == "1"
    assert res_2.headers.get("x-ratelimit-remaining") == "0"


@pytest.mark.asyncio
async def test_concurrent_rate_limit_burst() -> None:
    """Verifies simultaneous async bursts enforce exact atomic window capacity."""
    limiter = SlidingWindowRateLimiter(window_seconds=60.0, max_buckets=100)

    async def _hit() -> bool:
        allowed, _, _ = await asyncio.to_thread(limiter.check, "burst:10.0.0.1", 4)
        return allowed

    results = await asyncio.gather(*[_hit() for _ in range(10)])
    assert sum(1 for r in results if r) == 4
    assert sum(1 for r in results if not r) == 6


@pytest.mark.asyncio
async def test_redis_rate_limiter_cross_worker_quota() -> None:
    """Verifies two independent RedisSlidingWindowBackend workers enforce one shared ZSET quota."""
    shared_zsets: dict[str, dict[str, float]] = {}

    class FakePipeline:
        def __init__(self):
            self._ops = []

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return False

        def zremrangebyscore(self, key: str, min_score: float, max_score: float):
            self._ops.append(("zrem", key, min_score, max_score))

        def zcard(self, key: str):
            self._ops.append(("zcard", key))

        def zrange(self, key: str, start: int, end: int, withscores: bool = False):
            self._ops.append(("zrange", key, start, end, withscores))

        def zadd(self, key: str, mapping: dict[str, float]):
            self._ops.append(("zadd", key, mapping))

        def pexpire(self, key: str, _ms: int):
            self._ops.append(("pexpire", key))

        async def execute(self):
            out = []
            for op in self._ops:
                kind = op[0]
                key = op[1]
                zset = shared_zsets.setdefault(key, {})
                if kind == "zrem":
                    _, _, min_s, max_s = op
                    removed = 0
                    for m in [k for k, v in zset.items() if min_s <= v <= max_s]:
                        del zset[m]
                        removed += 1
                    out.append(removed)
                elif kind == "zcard":
                    out.append(len(zset))
                elif kind == "zrange":
                    ordered = sorted(zset.items(), key=lambda kv: kv[1])
                    out.append(ordered[:1])
                elif kind == "zadd":
                    zset.update(op[2])
                    out.append(len(op[2]))
                elif kind == "pexpire":
                    out.append(True)
            self._ops.clear()
            return out

    class FakeRedisClient:
        def pipeline(self, transaction: bool = True):
            return FakePipeline()

    fake_client = FakeRedisClient()
    worker_a = RedisSlidingWindowBackend("redis://fake:6379/0")
    worker_b = RedisSlidingWindowBackend("redis://fake:6379/0")
    worker_a._client = fake_client
    worker_b._client = fake_client

    r1 = await worker_a.check("ai:1.2.3.4", limit=2)
    r2 = await worker_b.check("ai:1.2.3.4", limit=2)
    r3 = await worker_a.check("ai:1.2.3.4", limit=2)

    assert r1 == (True, 1, 0)
    assert r2 == (True, 0, 0)
    assert r3 is not None and r3[0] is False and r3[2] >= 1
