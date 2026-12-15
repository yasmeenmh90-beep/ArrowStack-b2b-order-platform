"""Small in-memory sliding-window rate limiter.

Good enough for a single API process (the Docker setup runs one). With several
workers or servers each process would count separately; the fix is to back this
with Redis. That trade-off is documented in docs/security.md.
"""

import threading
import time
from collections import defaultdict, deque

from app.core.config import get_settings
from app.core.errors import RateLimitedError


class SlidingWindowLimiter:
    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def _prune(self, key: str, window: float, now: float) -> deque[float]:
        q = self._hits[key]
        while q and q[0] <= now - window:
            q.popleft()
        return q

    def check(self, key: str, limit: int, window: float, message: str) -> None:
        """Raise RateLimitedError if `key` already has `limit` hits in the window."""
        if not get_settings().rate_limit_enabled:
            return
        now = time.monotonic()
        with self._lock:
            q = self._prune(key, window, now)
            if len(q) >= limit:
                raise RateLimitedError(message, retry_after=max(1, int(q[0] + window - now) + 1))

    def hit(self, key: str, window: float) -> None:
        now = time.monotonic()
        with self._lock:
            self._prune(key, window, now).append(now)

    def check_and_hit(self, key: str, limit: int, window: float, message: str) -> None:
        self.check(key, limit, window, message)
        self.hit(key, window)

    def clear(self, key: str) -> None:
        with self._lock:
            self._hits.pop(key, None)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


limiter = SlidingWindowLimiter()
