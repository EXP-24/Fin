"""Per-user sliding-window quotas for the expensive endpoints (chat, upload).

A public demo runs on free tiers: every chat call spends Groq tokens and every
upload spends CPU on embedding. These limits keep one visitor from exhausting
them for everyone. State is in-process, which is correct for the single uvicorn
worker the app is deployed with. A limit of 0 disables the check (the default,
so local development and tests are unaffected).
"""

from __future__ import annotations

import os
import threading
import time

from fastapi import HTTPException

from . import config  # noqa: F401  (imported for its side effect: loads .env)


class SlidingWindowQuota:
    def __init__(self, limit: int, window_seconds: int, label: str) -> None:
        self.limit = limit
        self.window = window_seconds
        self.label = label
        self._hits: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def check(self, key: str) -> None:
        """Record one hit for ``key`` or raise 429 if the window is full."""
        if self.limit <= 0:
            return
        now = time.monotonic()
        with self._lock:
            recent = [t for t in self._hits.get(key, []) if now - t < self.window]
            if len(recent) >= self.limit:
                retry = int(self.window - (now - recent[0])) + 1
                self._hits[key] = recent
                raise HTTPException(
                    status_code=429,
                    detail=f"Bạn đã đạt giới hạn {self.limit} {self.label}. Vui lòng thử lại sau.",
                    headers={"Retry-After": str(retry)},
                )
            recent.append(now)
            self._hits[key] = recent
            # drop idle keys so the dict cannot grow without bound
            if len(self._hits) > 10_000:
                for k in [k for k, v in self._hits.items() if not v or now - v[-1] >= self.window]:
                    del self._hits[k]


chat_quota = SlidingWindowQuota(
    int(os.environ.get("FINSIGHT_CHAT_LIMIT_PER_HOUR", "0")), 3600, "câu hỏi mỗi giờ"
)
upload_quota = SlidingWindowQuota(
    int(os.environ.get("FINSIGHT_UPLOAD_LIMIT_PER_DAY", "0")), 86400, "tài liệu mỗi ngày"
)
