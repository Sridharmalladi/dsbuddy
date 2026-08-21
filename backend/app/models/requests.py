"""Pydantic v2 request models."""

from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field


class ProblemType(str, Enum):
    classification = "classification"
    regression = "regression"
    clustering = "clustering"
    unknown = "unknown"


class ChatRequest(BaseModel):
    """Payload for POST /chat."""

    session_id: str = Field(min_length=1, max_length=128)
    question: str = Field(min_length=1, max_length=2000)
    context_summary: str = Field(
        default="",
        max_length=4000,
        description="Dataset summary text carried from /analyze response",
    )
    context_insights: Optional[str] = Field(
        default=None,
        max_length=4000,
        description="JSON-serialised AgenticInsights from /analyze, optional",
    )
    analysis_id: str = Field(
        default="",
        max_length=64,
        description="UUID of the analysis row in Supabase — required to persist chat messages",
    )
    target_column: str = Field(default="", max_length=200)
    available_columns: list[str] = Field(
        default_factory=list,
        max_length=200,
        description="Real column names on the current analysis — a drop request is only honoured against this list",
    )
    already_dropped: list[str] = Field(
        default_factory=list,
        max_length=200,
        description="Columns already dropped earlier in this what-if thread",
    )
