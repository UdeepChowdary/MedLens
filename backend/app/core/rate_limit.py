"""Lightweight, bounded sliding-window rate limiter with optional Redis multi-worker backend."""

from __future__ import annotations

from collections import deque
import logging
import math
import threading
import time
from typing import Awaitable, Callable, Deque, Dict, Optional, Tuple
import uuid

from fastapi import Request, Response

from app.core.config import settings
from app.core.errors import RateLimitExceededError

logger = logging.getLogger(__name__)


class SlidingWindowRateLimiter:
    """Thread-safe, memory-bounded sliding-window rate limiter using monotonic timestamps."""

    def __init__(self, window_seconds: float = 60.0, max_buckets: int = 10_000):
        self.window_seconds = window_seconds
        self.max_buckets = max_buckets
        self._buckets: Dict[str, Deque[float]] = {}
        self._lock = threading.Lock()
        self._ops_since_prune = 0

    def _prune_stale_locked(self, now: float) -> None:
        """Removes expired timestamps and drops empty buckets to bound memory usage."""
        cutoff = now - self.window_seconds
        stale_keys = []
        for key, timestamps in self._buckets.items():
            while timestamps and timestamps[0] <= cutoff:
                timestamps.popleft()
            if not timestamps:
                stale_keys.append(key)
        for key in stale_keys:
            del self._buckets[key]

    def check(self, key: str, limit: int) -> Tuple[bool, int, int]:
        """Evaluates and records a request hit. Returns (allowed, remaining, retry_after_seconds)."""
        if limit <= 0:
            return True, 0, 0

        now = time.monotonic()
        cutoff = now - self.window_seconds

        with self._lock:
            self._ops_since_prune += 1
            if self._ops_since_prune >= 256:
                self._prune_stale_locked(now)
                self._ops_since_prune = 0

            dq = self._buckets.get(key)
            if dq is None:
                if len(self._buckets) >= self.max_buckets:
                    self._prune_stale_locked(now)
                while len(self._buckets) >= self.max_buckets:
                    oldest_key = next(iter(self._buckets))
                    del self._buckets[oldest_key]
                dq = deque()
                self._buckets[key] = dq

            while dq and dq[0] <= cutoff:
                dq.popleft()

            if len(dq) >= limit:
                retry_after = max(1, math.ceil(self.window_seconds - (now - dq[0])))
                return False, 0, retry_after

            dq.append(now)
            remaining = max(0, limit - len(dq))
            return True, remaining, 0

    def reset(self) -> None:
        """Clears all tracked buckets (used between automated tests)."""
        with self._lock:
            self._buckets.clear()
            self._ops_since_prune = 0


class RedisSlidingWindowBackend:
    """Distributed Redis ZSET sliding-window limiter with graceful fail-open/fallback."""

    def __init__(self, redis_url: str, window_seconds: float = 60.0):
        self.redis_url = redis_url
        self.window_seconds = window_seconds
        self._client = None

    def _get_client(self):
        if self._client is None:
            import redis.asyncio as aioredis
            self._client = aioredis.from_url(self.redis_url, decode_responses=True, socket_timeout=0.5)
        return self._client

    async def check(self, key: str, limit: int) -> Optional[Tuple[bool, int, int]]:
        """Checks distributed Redis ZSET window; returns None if Redis is unreachable."""
        if limit <= 0:
            return True, 0, 0
        now_ms = int(time.time() * 1000)
        window_ms = int(self.window_seconds * 1000)
        cutoff_ms = now_ms - window_ms
        redis_key = f"medlens:rl:{key}"
        member = f"{now_ms}:{uuid.uuid4().hex[:8]}"

        try:
            client = self._get_client()
            async with client.pipeline(transaction=True) as pipe:
                pipe.zremrangebyscore(redis_key, 0, cutoff_ms)
                pipe.zcard(redis_key)
                pipe.zrange(redis_key, 0, 0, withscores=True)
                _, current_count, oldest = await pipe.execute()

            if int(current_count) >= limit:
                oldest_ms = int(oldest[0][1]) if oldest else now_ms
                retry_after = max(1, math.ceil((oldest_ms + window_ms - now_ms) / 1000.0))
                return False, 0, retry_after

            async with client.pipeline(transaction=True) as pipe:
                pipe.zadd(redis_key, {member: now_ms})
                pipe.pexpire(redis_key, window_ms + 1000)
                await pipe.execute()

            remaining = max(0, limit - int(current_count) - 1)
            return True, remaining, 0
        except Exception as exc:
            logger.warning("Redis rate limiter unavailable (%s); falling back to local limiter.", exc)
            return None


rate_limiter = SlidingWindowRateLimiter()
_redis_backends: Dict[str, RedisSlidingWindowBackend] = {}


def _get_redis_backend(redis_url: str) -> RedisSlidingWindowBackend:
    backend = _redis_backends.get(redis_url)
    if backend is None:
        backend = RedisSlidingWindowBackend(redis_url=redis_url)
        _redis_backends[redis_url] = backend
    return backend


def get_client_ip(request: Request) -> str:
    """Extracts the peer IP from the socket without trusting spoofable client headers."""
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def rate_limit(bucket: str, limit_attr: str) -> Callable[[Request, Response], Awaitable[None]]:
    """Builds an async FastAPI dependency enforcing a per-IP sliding-window rate limit."""

    async def _enforce_rate_limit(request: Request, response: Response) -> None:
        if not getattr(settings, "RATE_LIMIT_ENABLED", True):
            return

        limit = int(getattr(settings, limit_attr, 0))
        if limit <= 0:
            return

        client_ip = get_client_ip(request)
        key = f"{bucket}:{client_ip}"

        result: Optional[Tuple[bool, int, int]] = None
        redis_url = getattr(settings, "REDIS_URL", None)
        if redis_url:
            result = await _get_redis_backend(redis_url).check(key=key, limit=limit)

        if result is None:
            result = rate_limiter.check(key=key, limit=limit)

        allowed, remaining, retry_after = result
        if not allowed:
            raise RateLimitExceededError(
                retry_after=retry_after,
                limit=limit,
                bucket=bucket,
            )

        rate_headers = {
            "X-RateLimit-Limit": str(limit),
            "X-RateLimit-Remaining": str(remaining),
        }
        request.state.rate_limit_headers = rate_headers
        for header_name, header_val in rate_headers.items():
            response.headers[header_name] = header_val

    return _enforce_rate_limit
