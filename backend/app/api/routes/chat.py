"""POST /chat/stream — streaming SSE chat about an analysed dataset.
GET  /analyses/{id}/chat — fetch persisted chat history for an analysis.
"""

from typing import Any

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from loguru import logger

from app.core.auth import get_current_user
from app.core.config import settings
from app.core.rate_limit import rate_limit
from app.models.requests import ChatRequest
from app.services import analyses_repo, chat_client

router = APIRouter(tags=["chat"])

_chat_rate_limit = rate_limit("chat", settings.rate_limit_chat_per_minute)


@router.post("/chat/stream", dependencies=[Depends(_chat_rate_limit)])
async def chat_stream(
    request: ChatRequest,
    user_id: str = Depends(get_current_user),
) -> StreamingResponse:
    """Stream an AI response about the dataset, one token at a time.

    SSE event types:
      {"type": "delta", "text": "..."}   — text chunk
      {"type": "done", "remaining": N}   — stream finished, N messages left
      {"type": "error", "message": "..."} — error
    """
    logger.info("Chat stream request", session_id=request.session_id, user_id=user_id)

    return StreamingResponse(
        chat_client.chat_stream(
            session_id=request.session_id,
            question=request.question,
            context_summary=request.context_summary,
            context_insights=request.context_insights,
            user_id=user_id,
            analysis_id=request.analysis_id,
            target_column=request.target_column,
            available_columns=request.available_columns,
            already_dropped=request.already_dropped,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/analyses/{analysis_id}/chat")
async def get_chat_history(
    analysis_id: str,
    user_id: str = Depends(get_current_user),
) -> list[dict[str, Any]]:
    """Return full chat history for one analysis, user-scoped."""
    history = analyses_repo.get_chat_history(analysis_id, user_id)
    return history
