"""Supabase persistence for analyses and chat messages.

All writes/reads go through the service-role client but always include
user_id in WHERE clauses — belt-and-suspenders on top of RLS.
"""

import json
from typing import Any, Optional
from uuid import UUID

from loguru import logger
from postgrest.exceptions import APIError

from app.models.responses import AgenticInsights, AnalyzeResponse, FeatureGraph
from app.services.supabase_client import get_client


# ---------------------------------------------------------------------------
# Analyses
# ---------------------------------------------------------------------------

def save_analysis(user_id: str, result: AnalyzeResponse) -> str:
    """Insert one row into `analyses` and return its uuid string.

    Returns empty string on failure — callers log the error but don't crash
    the response. The analysis result has already been computed and streamed;
    a DB write failure shouldn't undo the user's analysis.
    """
    fi = result.file_info
    insights = result.insights
    quality_score = _derive_quality_score(insights)
    summary = insights.summary if insights else ""

    row: dict[str, Any] = {
        "user_id": user_id,
        "filename": fi.filename,
        "target_column": "",  # populated below from AnalyzeResponse when available
        "problem_type": "unknown",
        "row_count": fi.row_count,
        "column_count": fi.column_count,
        "quality_score": quality_score,
        "summary": summary,
        "full_insights": insights.model_dump() if insights else None,
        "graph": result.graph.model_dump() if result.graph else None,
    }

    try:
        client = get_client()
        resp = client.table("analyses").insert(row).execute()
        record_id: str = resp.data[0]["id"]
        logger.info("Analysis saved to Supabase", analysis_id=record_id, user_id=user_id)
        return record_id
    except (APIError, Exception) as exc:
        logger.error("Failed to save analysis", error=str(exc), user_id=user_id)
        return ""


def save_analysis_with_meta(
    user_id: str,
    result: AnalyzeResponse,
    target_column: str,
    problem_type: str,
    domain: Optional[str],
) -> str:
    """Like save_analysis but includes target/problem_type/domain metadata."""
    fi = result.file_info
    insights = result.insights
    quality_score = _derive_quality_score(insights)
    summary = insights.summary if insights else ""

    row: dict[str, Any] = {
        "user_id": user_id,
        "filename": fi.filename,
        "target_column": target_column,
        "problem_type": problem_type,
        "domain": domain,
        "row_count": fi.row_count,
        "column_count": fi.column_count,
        "quality_score": quality_score,
        "summary": summary,
        "full_insights": insights.model_dump() if insights else None,
        "graph": result.graph.model_dump() if result.graph else None,
    }

    try:
        client = get_client()
        resp = client.table("analyses").insert(row).execute()
        record_id: str = resp.data[0]["id"]
        logger.info("Analysis saved", analysis_id=record_id)
        return record_id
    except (APIError, Exception) as exc:
        logger.error("Failed to save analysis", error=str(exc))
        return ""


# ---------------------------------------------------------------------------
# Chat messages
# ---------------------------------------------------------------------------

def save_chat_message(
    analysis_id: str,
    user_id: str,
    role: str,
    content: str,
) -> None:
    """Insert one chat message row. Silently logs on failure."""
    row: dict[str, Any] = {
        "analysis_id": analysis_id,
        "user_id": user_id,
        "role": role,
        "content": content,
    }
    try:
        get_client().table("chat_messages").insert(row).execute()
        logger.debug("Chat message saved", role=role, analysis_id=analysis_id)
    except (APIError, Exception) as exc:
        logger.error("Failed to save chat message", error=str(exc))


def get_chat_history(analysis_id: str, user_id: str) -> list[dict[str, Any]]:
    """Return all chat messages for an analysis, ordered by created_at asc."""
    try:
        resp = (
            get_client()
            .table("chat_messages")
            .select("role, content, created_at")
            .eq("analysis_id", analysis_id)
            .eq("user_id", user_id)
            .order("created_at", desc=False)
            .execute()
        )
        return resp.data or []
    except (APIError, Exception) as exc:
        logger.error("Failed to fetch chat history", error=str(exc))
        return []


# ---------------------------------------------------------------------------
# History queries
# ---------------------------------------------------------------------------

def list_analyses(user_id: str) -> list[dict[str, Any]]:
    """Return lightweight analysis rows for history list view.

    full_insights and graph are excluded — too heavy for a list.
    """
    try:
        resp = (
            get_client()
            .table("analyses")
            .select("id, filename, target_column, quality_score, summary, row_count, column_count, created_at")
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .execute()
        )
        return resp.data or []
    except (APIError, Exception) as exc:
        logger.error("Failed to list analyses", error=str(exc))
        return []


def get_analysis(analysis_id: str, user_id: str) -> Optional[dict[str, Any]]:
    """Return a single full analysis row (includes full_insights + graph).

    Returns None if not found or not owned by user_id.
    """
    try:
        resp = (
            get_client()
            .table("analyses")
            .select("*")
            .eq("id", analysis_id)
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
        rows = resp.data or []
        return rows[0] if rows else None
    except (APIError, Exception) as exc:
        logger.error("Failed to get analysis", error=str(exc))
        return None


# ---------------------------------------------------------------------------
# Helper
# ---------------------------------------------------------------------------

def _derive_quality_score(insights: Optional[Any]) -> str:
    """Map insight severity distribution to good / moderate / poor."""
    if not insights or not insights.insights:
        return "unknown"
    high = sum(1 for i in insights.insights if i.severity == "high")
    medium = sum(1 for i in insights.insights if i.severity == "medium")
    if high >= 2:
        return "poor"
    if high == 1 or medium >= 3:
        return "moderate"
    return "good"
