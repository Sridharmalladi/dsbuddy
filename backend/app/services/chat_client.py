"""Chat service — streaming SSE, 10-message limit per session."""

import asyncio
import json
import queue
import re
import threading
from typing import AsyncGenerator, Optional

import redis as redis_lib
from loguru import logger

from app.core.config import settings
from app.core.redis_client import get_redis
from app.services import analyses_repo
from app.services.llm.base import PromptBlock
from app.services.llm.factory import get_provider

_MAX_MESSAGES = 10
_MAX_TOKENS = 600

# What-if column drops are parsed with a keyword + exact-name match, not an
# LLM call — consistent with the rest of the product: nothing here gets to
# guess which columns to drop, it's matched against the real column list or
# it doesn't happen. Cheaper and more reliable than an intent-classification
# call for this narrow a job, too.
_DROP_KEYWORDS = ("drop", "remove", "exclude", "without", "get rid of", "delete", "take out")


def parse_drop_request(question: str, candidate_columns: list[str]) -> list[str]:
    """Return the subset of candidate_columns explicitly mentioned in question,
    if question also contains a drop-intent keyword. Empty list = not a
    drop request (or no real column was named), so callers fall through to
    normal prose chat.
    """
    q_lower = question.lower()
    if not any(kw in q_lower for kw in _DROP_KEYWORDS):
        return []
    matched = []
    for col in candidate_columns:
        if re.search(r"\b" + re.escape(col.lower()) + r"\b", q_lower):
            matched.append(col)
    return matched

_SYSTEM_PROMPT = """You are dsbuddy — a sharp, friendly data science assistant. The user has just run an automated analysis on their dataset and can see the results on screen. Your job is to answer their follow-up questions.

Rules you must follow without exception:
- Write in plain conversational prose. Never use markdown headers (##, ###), never use asterisks for bold or bullets, never use hashtags.
- If you need to list things, write them out naturally: "There are three issues: first... second... third..."
- Only say things you can support from the context provided. If the answer is not in the context, say "I don't see that in the analysis" rather than guessing.
- Be direct and human. One or two clear sentences is almost always better than a long explanation.
- Do not repeat the user's question back to them.
- Do not start with filler phrases like "Great question!" or "Certainly!"."""


# ---------------------------------------------------------------------------
# Redis helpers
# ---------------------------------------------------------------------------

_IN_MEMORY_STORE: dict[str, int] = {}


def _get_message_count(session_id: str) -> int:
    r = get_redis()
    if r is not None:
        try:
            val = r.get(f"chat:count:{session_id}")
            return int(val) if val else 0
        except redis_lib.RedisError:
            pass
    return _IN_MEMORY_STORE.get(session_id, 0)


def _increment_message_count(session_id: str) -> int:
    r = get_redis()
    if r is not None:
        try:
            key = f"chat:count:{session_id}"
            new_count = r.incr(key)
            r.expire(key, 3600)
            return int(new_count)
        except redis_lib.RedisError:
            pass
    count = _IN_MEMORY_STORE.get(session_id, 0) + 1
    _IN_MEMORY_STORE[session_id] = count
    return count


# ---------------------------------------------------------------------------
# Streaming entry point
# ---------------------------------------------------------------------------

async def chat_stream(
    session_id: str,
    question: str,
    context_summary: str,
    context_insights: Optional[str],
    user_id: str = "",
    analysis_id: str = "",
    target_column: str = "",
    available_columns: Optional[list[str]] = None,
    already_dropped: Optional[list[str]] = None,
) -> AsyncGenerator[str, None]:
    """Async generator yielding SSE-formatted strings."""
    used = await asyncio.to_thread(_get_message_count, session_id)
    if used >= _MAX_MESSAGES:
        yield f'data: {{"type":"error","message":"You have used all {_MAX_MESSAGES} messages for this session."}}\n\n'
        return

    already_dropped = already_dropped or []
    candidates = [
        c for c in (available_columns or [])
        if c != target_column and c not in already_dropped
    ]
    requested = parse_drop_request(question, candidates) if candidates else []

    if requested:
        new_count = await asyncio.to_thread(_increment_message_count, session_id)
        merged = already_dropped + requested
        if user_id and analysis_id:
            # Worded as a proposal, not a completed action — confirming and
            # actually rerunning happens client-side, after this note is
            # already saved, so it can't assert an outcome it doesn't know yet.
            note = f"Proposed dropping {', '.join(requested)} and rerunning the analysis."
            await asyncio.to_thread(analyses_repo.save_chat_message, analysis_id, user_id, "user", question)
            await asyncio.to_thread(analyses_repo.save_chat_message, analysis_id, user_id, "assistant", note)
        remaining = max(0, _MAX_MESSAGES - new_count)
        yield f'data: {{"type":"transform","drop_columns":{json.dumps(merged)},"remaining":{remaining}}}\n\n'
        logger.info("What-if drop detected", session_id=session_id, dropped=requested)
        return

    user_blocks = _build_user_blocks(question, context_summary, context_insights)

    # Run the blocking provider stream in a thread, feed chunks to a queue
    q: queue.Queue[str | None] = queue.Queue()
    # Collect the full response text so we can persist it after streaming
    response_parts: list[str] = []

    def _run_stream() -> None:
        try:
            for text in get_provider().stream(
                model=settings.llm_class,
                max_tokens=_MAX_TOKENS,
                temperature=0,
                system=_SYSTEM_PROMPT,
                blocks=user_blocks,
            ):
                response_parts.append(text)
                q.put(f'data: {{"type":"delta","text":{json.dumps(text)}}}\n\n')

            new_count = _increment_message_count(session_id)
            remaining = max(0, _MAX_MESSAGES - new_count)
            q.put(f'data: {{"type":"done","remaining":{remaining}}}\n\n')
        except Exception as exc:
            logger.error("Chat stream error", error=str(exc))
            q.put(f'data: {{"type":"error","message":{json.dumps(str(exc))}}}\n\n')
        finally:
            q.put(None)  # sentinel

    thread = threading.Thread(target=_run_stream, daemon=True)
    thread.start()

    loop = asyncio.get_event_loop()
    while True:
        chunk = await loop.run_in_executor(None, q.get)
        if chunk is None:
            break
        yield chunk

    await asyncio.to_thread(thread.join)

    # Persist both sides of the conversation after stream finishes
    if user_id and analysis_id and response_parts:
        full_response = "".join(response_parts)
        await asyncio.to_thread(analyses_repo.save_chat_message, analysis_id, user_id, "user", question)
        await asyncio.to_thread(analyses_repo.save_chat_message, analysis_id, user_id, "assistant", full_response)

    logger.info("Chat stream complete", session_id=session_id)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _build_user_blocks(
    question: str,
    context_summary: str,
    context_insights: Optional[str],
) -> list[PromptBlock]:
    context_parts: list[str] = []
    if context_summary:
        context_parts.append(f"Dataset analysis context:\n{context_summary}")
    if context_insights:
        context_parts.append(f"Detailed insights (JSON):\n{context_insights}")

    blocks: list[PromptBlock] = []
    if context_parts:
        blocks.append(PromptBlock("\n\n".join(context_parts), cacheable=True))
    blocks.append(PromptBlock(question))
    return blocks
