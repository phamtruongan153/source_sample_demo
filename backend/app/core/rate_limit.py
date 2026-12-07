"""Rate limiting primitive.

`InMemoryRateLimiter` is a sliding-window limiter suitable for local/test and
single-instance deployments. Multi-replica production MUST add gateway or
shared-backend limiting (see docs/security.md); the `RateLimiter` protocol is
the seam for that.
"""

from __future__ import annotations

import asyncio
import math
import time
from collections import deque
from typing import Protocol


class RateLimiter(Protocol):
    async def hit(self, key: str, limit: int, window_seconds: int) -> int | None:
        """Register a hit. Returns `retry_after` seconds when the limit is exceeded."""
        ...

    async def reset(self, key: str | None = None) -> None: ...


class InMemoryRateLimiter:
    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = {}
        self._lock = asyncio.Lock()

    async def hit(self, key: str, limit: int, window_seconds: int) -> int | None:
        now = time.monotonic()
        async with self._lock:
            bucket = self._hits.setdefault(key, deque())
            while bucket and bucket[0] <= now - window_seconds:
                bucket.popleft()
            if len(bucket) >= limit:
                return max(1, math.ceil(bucket[0] + window_seconds - now))
            bucket.append(now)
            return None

    async def reset(self, key: str | None = None) -> None:
        async with self._lock:
            if key is None:
                self._hits.clear()
            else:
                self._hits.pop(key, None)


rate_limiter: RateLimiter = InMemoryRateLimiter()
