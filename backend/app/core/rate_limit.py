"""Lightweight, bounded in-memory sliding-window rate limiter for MedLens API routes."""

from __future__ import annotations

from collections import deque
import math
import threading
import time
from typing import Callable, Deque, Dict, Tuple

from fastapi import Request, Response

from app.core.config import settings
from app.core.errors import RateLimitExceededError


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
                    # Evict oldest inserted/tracked bucket if still at capacity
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


rate_limiter = SlidingWindowRateLimiter()


def get_client_ip(request: Request) -> str:
    """Extracts the peer IP from the socket without trusting spoofable client headers."""
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def rate_limit(bucket: str, limit_attr: str) -> Callable[[Request, Response], None]:
    """Builds a FastAPI dependency enforcing a per-IP sliding-window rate limit."""

    def _enforce_rate_limit(request: Request, response: Response) -> None:
        if not getattr(settings, "RATE_LIMIT_ENABLED", True):
            return

        limit = int(getattr(settings, limit_attr, 0))
        if limit <= 0:
            return

        client_ip = get_client_ip(request)
        key = f"{bucket}:{client_ip}"
        allowed, remaining, retry_after = rate_limiter.check(key=key, limit=limit)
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
