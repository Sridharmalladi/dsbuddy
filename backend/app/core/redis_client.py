"""Shared Redis client — one pooled connection for the process, in-memory
fallback when unreachable.

Opening a brand-new TCP connection per call doesn't scale under load. This
holds one connection pool for the process lifetime; callers get None back
when Redis is unreachable so they can fall back to in-memory state instead
of raising.
"""

from functools import lru_cache
from typing import Optional

import redis as redis_lib
from loguru import logger

from app.core.config import settings


@lru_cache(maxsize=1)
def _pool() -> redis_lib.ConnectionPool:
    return redis_lib.ConnectionPool.from_url(
        settings.redis_url, socket_connect_timeout=1, socket_timeout=1
    )


def get_redis() -> Optional[redis_lib.Redis]:
    """Return a pooled Redis client, or None if Redis is unreachable."""
    try:
        client = redis_lib.Redis(connection_pool=_pool())
        client.ping()
        return client
    except (redis_lib.RedisError, OSError) as exc:
        logger.debug("Redis unavailable, falling back to in-memory state", error=str(exc))
        return None
