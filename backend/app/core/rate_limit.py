"""Fixed-window rate limiting — Redis-backed with an in-memory fallback.

Mirrors the fallback pattern already used by chat_client for message counts:
Redis when reachable, an in-process dict otherwise. The in-memory fallback
means limits are per-process under a multi-worker deployment — acceptable at
current scale; move to Redis-only enforcement once multiple workers share
one Redis instance in production.
"""

import time

import redis as redis_lib
from fastapi import Depends, HTTPException, status
from loguru import logger

from app.core.auth import get_current_user
from app.core.redis_client import get_redis

_IN_MEMORY_WINDOWS: dict[str, tuple[int, int]] = {}  # key -> (window_start_minute, count)


def _incr_window(key: str) -> int:
    """Increment the counter for the current 60s window; return the new count."""
    window = int(time.time() // 60)

    r = get_redis()
    if r is not None:
        try:
            redis_key = f"ratelimit:{key}:{window}"
            count = r.incr(redis_key)
            r.expire(redis_key, 60)
            return int(count)
        except redis_lib.RedisError:
            pass

    stored_window, stored_count = _IN_MEMORY_WINDOWS.get(key, (window, 0))
    stored_count = stored_count + 1 if stored_window == window else 1
    _IN_MEMORY_WINDOWS[key] = (window, stored_count)
    return stored_count


def rate_limit(scope: str, limit_per_minute: int):
    """Build a FastAPI dependency enforcing `limit_per_minute` requests/60s per user.

    Depends on get_current_user so the limiter key is the authenticated user_id
    rather than a shared anonymous bucket.
    """

    def _dependency(user_id: str = Depends(get_current_user)) -> None:
        count = _incr_window(f"{scope}:{user_id}")
        if count > limit_per_minute:
            logger.warning("Rate limit exceeded", scope=scope, user_id=user_id, count=count)
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "error": f"Rate limit exceeded — max {limit_per_minute} requests/minute for {scope}.",
                    "code": "RATE_LIMIT",
                    "where": scope,
                },
                headers={"Retry-After": "60"},
            )

    return _dependency
