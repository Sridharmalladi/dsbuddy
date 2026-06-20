"""POST /chat — single-turn Q&A about an analysed dataset."""

from fastapi import APIRouter, HTTPException, status
from loguru import logger

import anthropic

from app.models.requests import ChatRequest
from app.models.responses import ChatResponse
from app.services import chat_client

router = APIRouter(prefix="/chat", tags=["chat"])


@router.post("", response_model=ChatResponse, status_code=status.HTTP_200_OK)
async def chat(request: ChatRequest) -> ChatResponse:
    """Answer one question about a dataset using context from /analyze.

    Hard limit: 3 messages per session_id. Returns messages_remaining so the
    frontend can disable the input field when the quota is exhausted.
    """
    logger.info("Chat endpoint called", session_id=request.session_id)

    try:
        answer, remaining = chat_client.chat(
            session_id=request.session_id,
            question=request.question,
            context_summary=request.context_summary,
            context_insights=request.context_insights,
        )
    except PermissionError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={"error": str(exc), "code": "SESSION_LIMIT", "where": "chat"},
        ) from exc
    except anthropic.RateLimitError as exc:
        logger.warning("Anthropic rate limit hit during chat")
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={"error": "Anthropic rate limit reached", "code": "RATE_LIMIT", "where": "chat"},
        ) from exc
    except anthropic.APIStatusError as exc:
        logger.error("Chat LLM error", status=exc.status_code, error=str(exc))
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={"error": "LLM unavailable", "code": "LLM_ERROR", "where": "chat"},
        ) from exc
    except anthropic.APIConnectionError as exc:
        logger.error("Chat LLM connection error", error=str(exc))
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={"error": "LLM connection failed", "code": "LLM_CONNECTION", "where": "chat"},
        ) from exc

    return ChatResponse(
        answer=answer,
        messages_remaining=remaining,
        session_id=request.session_id,
    )
