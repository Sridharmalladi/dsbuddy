"""GET /analyses — list all analyses for the current user.
GET /analyses/{id} — full analysis detail with chat history.
"""

from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from loguru import logger

from app.core.auth import get_current_user
from app.services import analyses_repo

router = APIRouter(prefix="/analyses", tags=["analyses"])


@router.get("")
def list_analyses(user_id: str = Depends(get_current_user)) -> list[dict[str, Any]]:
    """Return all analyses for the current user, newest first.

    Excludes full_insights and graph to keep list responses lightweight.
    """
    results = analyses_repo.list_analyses(user_id)
    logger.info("List analyses", user_id=user_id, count=len(results))
    return results


@router.get("/{analysis_id}")
def get_analysis(
    analysis_id: str,
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Return a single analysis including full_insights, graph, and chat history.

    Returns 404 if the analysis doesn't exist or belongs to a different user.
    """
    row = analyses_repo.get_analysis(analysis_id, user_id)
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": "Analysis not found.", "code": "NOT_FOUND", "where": "analyses"},
        )

    # Attach chat history inline so frontend gets everything in one request
    row["chat_history"] = analyses_repo.get_chat_history(analysis_id, user_id)
    logger.info("Get analysis", analysis_id=analysis_id, user_id=user_id)
    return row
