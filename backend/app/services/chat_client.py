"""Chat service — Haiku-only, 3-message hard limit per session.

Session state is stored in Redis when available; falls back to a
module-level in-memory dict so the server stays functional without Redis.
The in-memory store is not shared across workers, so use Redis in production.
"""

import json
from typing import Optional

import anthropic
import redis as redis_lib
from loguru import logger

from app.core.config import settings

_CLIENT = anthropic.Anthropic(api_key=settings.anthropic_api_key)

_MAX_MESSAGES = 3
_MAX_TOKENS = 300

# In-memory fallback: session_id -> message count used
_IN_MEMORY_STORE: dict[str, int] = {}

_SYSTEM_PROMPT = (
    "You are a helpful data science assistant. "
    "The user has already analysed a dataset and you have access to a summary "
    "of that analysis. Answer questions concisely and precisely. "
    "If the answer requires information not in the provided context, say so rather "
    "than guessing. Keep answers under 3 sentences unless a list is clearly better."
)


# ---------------------------------------------------------------------------
# Redis helpers
# ---------------------------------------------------------------------------

def _get_redis() -> Optional[redis_lib.Redis]:
    """Return a Redis client if the server is reachable, else None."""
    try:
        r = redis_lib.from_url(settings.redis_url, socket_connect_timeout=1)
        r.ping()
        return r
    except (redis_lib.RedisError, OSError):
        logger.debug("Redis unavailable — using in-memory session store")
        return None


def _get_message_count(session_id: str) -> int:
    """Return how many messages this session has already used."""
    r = _get_redis()
    if r is not None:
        try:
            val = r.get(f"chat:count:{session_id}")
            return int(val) if val else 0
        except redis_lib.RedisError as exc:
            logger.warning("Redis read error, falling back to memory", error=str(exc))
    return _IN_MEMORY_STORE.get(session_id, 0)


def _increment_message_count(session_id: str) -> int:
    """Increment and return the new message count. TTL = 1 hour."""
    r = _get_redis()
    if r is not None:
        try:
            key = f"chat:count:{session_id}"
            new_count = r.incr(key)
            r.expire(key, 3600)
            return int(new_count)
        except redis_lib.RedisError as exc:
            logger.warning("Redis write error, falling back to memory", error=str(exc))
    count = _IN_MEMORY_STORE.get(session_id, 0) + 1
    _IN_MEMORY_STORE[session_id] = count
    return count


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------

def chat(
    session_id: str,
    question: str,
    context_summary: str,
    context_insights: Optional[str],
) -> tuple[str, int]:
    """Answer one question for the session.

    Returns (answer_text, messages_remaining).
    Raises PermissionError when the session has exhausted its message quota.
    Raises anthropic.APIStatusError / APIConnectionError on LLM failures.
    """
    logger.info("Chat request", session_id=session_id)

    used = _get_message_count(session_id)
    if used >= _MAX_MESSAGES:
        logger.warning("Session limit reached", session_id=session_id, used=used)
        raise PermissionError(
            f"Session '{session_id}' has reached the {_MAX_MESSAGES}-message limit."
        )

    user_content = _build_user_content(question, context_summary, context_insights)

    logger.debug("Calling Haiku for chat", session_id=session_id)
    response = _CLIENT.messages.create(
        model=settings.llm_class,
        max_tokens=_MAX_TOKENS,
        temperature=0,
        system=[
            {
                "type": "text",
                "text": _SYSTEM_PROMPT,
                "cache_control": {"type": "ephemeral"},
            }
        ],
        messages=[{"role": "user", "content": user_content}],
    )

    answer = response.content[0].text if response.content else ""
    new_count = _increment_message_count(session_id)
    remaining = max(0, _MAX_MESSAGES - new_count)

    logger.info(
        "Chat response sent",
        session_id=session_id,
        messages_used=new_count,
        messages_remaining=remaining,
    )
    return answer, remaining


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _build_user_content(
    question: str,
    context_summary: str,
    context_insights: Optional[str],
) -> list[dict]:
    """Build the user message blocks, caching the context portion."""
    context_parts: list[str] = []
    if context_summary:
        context_parts.append(f"Dataset summary:\n{context_summary}")
    if context_insights:
        context_parts.append(f"Analysis insights (JSON):\n{context_insights}")

    if context_parts:
        return [
            {
                "type": "text",
                "text": "\n\n".join(context_parts),
                "cache_control": {"type": "ephemeral"},
            },
            {
                "type": "text",
                "text": f"Question: {question}",
            },
        ]
    return [{"type": "text", "text": f"Question: {question}"}]
