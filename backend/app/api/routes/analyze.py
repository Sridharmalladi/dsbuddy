"""POST /analyze — streaming SSE analysis pipeline."""

import asyncio
import json
import math
from typing import Annotated, AsyncGenerator, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import StreamingResponse
from loguru import logger

from app.core.auth import get_current_user
from app.core.config import settings
from app.core.rate_limit import rate_limit
from app.models.requests import ProblemType
from app.models.responses import AnalyzeResponse, FileInfo
from app.services import analyses_repo
from app.services import graph_builder as graph_svc
from app.services import leakage as leakage_svc
from app.services import llm_client
from app.services import profiler as profiler_svc
from app.services import semantic_scanner as scanner_svc
from app.services import model_trainer
from app.services.llm.base import LLMConnectionError, LLMRateLimitError, LLMStatusError
from app.services.pipeline import StageTracker
from app.services.profiler import resolve_problem_type
from app.services.file_loader import load_dataframe

router = APIRouter(prefix="/analyze", tags=["analyze"])

_analyze_rate_limit = rate_limit("analyze", settings.rate_limit_analyze_per_minute)


def _sse(step: str, message: str, data: str | None = None) -> str:
    """Format one SSE event line."""
    if data is not None:
        return f'data: {{"step":"{step}","message":{_json_str(message)},"data":{data}}}\n\n'
    return f'data: {{"step":"{step}","message":{_json_str(message)}}}\n\n'


def _json_str(s: str) -> str:
    return json.dumps(s)


async def _stream(
    df,
    file_info: FileInfo,
    target_column: str,
    problem_type: ProblemType,
    pre_sampled: bool,
    user_id: str = "",
    domain: Optional[str] = None,
    parent_analysis_id: Optional[str] = None,
    dropped_columns: Optional[list[str]] = None,
) -> AsyncGenerator[str, None]:
    """Async generator that runs each analysis step and yields SSE events."""
    try:
        # Resolve problem type once here — passed to all downstream services
        # so they never independently re-detect and potentially disagree.
        resolved_type = resolve_problem_type(df, target_column, problem_type)
        logger.info("Problem type resolved", requested=problem_type, resolved=resolved_type)

        # Step 1 — semantic scanning
        stage = StageTracker("scanning")
        yield stage.start("Labeling columns with Claude Haiku...")
        semantic_labels = await asyncio.to_thread(scanner_svc.scan, df)
        yield stage.done("Column labels ready", metadata={"columns_labeled": len(semantic_labels)})

        # Step 2 — statistical profiling
        stage = StageTracker("profiling")
        yield stage.start("Computing statistical profile...")
        data_profile = await asyncio.to_thread(
            profiler_svc.profile, df, target_column, resolved_type, pre_sampled
        )
        yield stage.done(
            "Statistics computed",
            metadata={"duplicate_pct": data_profile.duplicate_pct, "sampled": data_profile.sampled},
        )

        # Step 3 — feature graph
        stage = StageTracker("graph")
        yield stage.start("Mapping feature relationships...")
        feature_graph = await asyncio.to_thread(graph_svc.build_graph, df, target_column)
        yield stage.done(
            "Feature graph ready",
            metadata={"edges": len(feature_graph.edges), "clusters": len(feature_graph.multicollinearity_clusters)},
        )

        # Step 3.5 — deterministic leakage detection (computed, not LLM-guessed —
        # runs before reasoning so the LLM explains real signals, not invents them)
        leakage_evidence = await asyncio.to_thread(
            leakage_svc.detect, df, target_column, resolved_type, data_profile.top_correlations
        )

        # Step 4 — model training (uses resolved_type — no re-detection in trainer)
        stage = StageTracker("training")
        yield stage.start("Training models on a held-out test set...")
        model_scores = await asyncio.to_thread(model_trainer.train, df, target_column, resolved_type)
        yield stage.done(f"Trained {len(model_scores)} models", metadata={"model_count": len(model_scores)})

        # Step 5 — LLM reasoning (non-fatal: pipeline continues without insights on failure)
        agentic_insights = None
        stage = StageTracker("reasoning")
        yield stage.start("Claude Sonnet is thinking...")
        try:
            agentic_insights = await asyncio.to_thread(
                llm_client.reason,
                profile=data_profile,
                graph=feature_graph,
                semantic_labels=semantic_labels,
                target_column=target_column,
                problem_type=resolved_type,
                leakage_evidence=leakage_evidence,
            )
            yield stage.done("AI insights ready", metadata={"insight_count": len(agentic_insights.insights)})
        except LLMRateLimitError:
            logger.warning("Rate limit hit during reasoning — insights skipped")
            yield stage.error("AI provider rate limit reached — continuing without insights", "rate_limited")
        except (LLMStatusError, LLMConnectionError) as exc:
            logger.warning("Agentic reasoning skipped", error=str(exc))
            yield stage.error("AI insights unavailable — continuing without them", str(exc)[:200])
        except ValueError as exc:
            logger.error("Insights parse failed after retry", error=str(exc))
            yield stage.error("AI insights unavailable — continuing without them", str(exc)[:200])

        # Build preview rows — sanitize non-JSON-safe floats
        preview_rows = _safe_preview(df.head(20).to_dicts())

        result = AnalyzeResponse(
            file_info=file_info,
            target_column=target_column,
            problem_type=resolved_type.value,
            domain=domain,
            semantic_labels=semantic_labels,
            profile=data_profile,
            graph=feature_graph,
            insights=agentic_insights,
            model_scores=model_scores,
            leakage_evidence=leakage_evidence,
            preview_rows=preview_rows,
        )

        # Persist to Supabase — non-blocking, failure won't break the response
        analysis_id = ""
        if user_id:
            analysis_id = await asyncio.to_thread(
                analyses_repo.save_analysis_with_meta,
                user_id, result, target_column, resolved_type.value, domain,
                parent_analysis_id, dropped_columns,
            )

        # Embed analysis_id in the done payload so frontend can reference it
        result_dict = json.loads(result.model_dump_json())
        result_dict["analysis_id"] = analysis_id
        yield _sse("done", "Analysis complete", data=json.dumps(result_dict))

    except Exception as exc:
        logger.error("Stream analysis failed", error=str(exc))
        yield f'data: {{"step":"error","message":{json.dumps(str(exc))}}}\n\n'


def _safe_preview(rows: list[dict]) -> list[dict]:
    """Replace NaN/Infinity floats with None so JSON serialization is valid."""
    out = []
    for row in rows:
        clean = {}
        for k, v in row.items():
            if isinstance(v, float) and (math.isnan(v) or math.isinf(v)):
                clean[k] = None
            else:
                clean[k] = v
        out.append(clean)
    return out


@router.post("", dependencies=[Depends(_analyze_rate_limit)])
async def analyze(
    file: Annotated[UploadFile, File(description="CSV, XLSX, or Parquet dataset")],
    target_column: Annotated[str, Form(description="Name of the prediction target column")],
    problem_type: Annotated[ProblemType, Form()] = ProblemType.unknown,
    domain: Annotated[Optional[str], Form(description="Optional domain hint")] = None,
    drop_columns: Annotated[
        Optional[str], Form(description="Comma-separated column names to drop before analysis — a what-if rerun")
    ] = None,
    parent_analysis_id: Annotated[
        Optional[str], Form(description="Root analysis id this what-if rerun belongs to")
    ] = None,
    user_id: str = Depends(get_current_user),
) -> StreamingResponse:
    logger.info(
        "Analyze request received",
        filename=file.filename,
        target_column=target_column,
        problem_type=problem_type,
        drop_columns=drop_columns,
    )

    content = await file.read()

    try:
        df = load_dataframe(content, file.filename or "upload")
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"error": str(exc), "code": "INVALID_FILE", "where": "file_loader"},
        ) from exc
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"error": str(exc), "code": "PARSE_ERROR", "where": "file_loader"},
        ) from exc

    requested: list[str] = []
    if drop_columns:
        requested = [c.strip() for c in drop_columns.split(",") if c.strip()]
        if target_column in requested:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"error": f"Can't drop the target column '{target_column}'.", "code": "INVALID_DROP", "where": "analyze"},
            )
        missing = [c for c in requested if c not in df.columns]
        if missing:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"error": f"Column(s) not found: {', '.join(missing)}", "code": "INVALID_DROP", "where": "analyze"},
            )
        df = df.drop(requested)
        if df.width < 2:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"error": "Too few columns left to analyse after dropping those.", "code": "INVALID_DROP", "where": "analyze"},
            )

    if target_column not in df.columns:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "error": f"Target column '{target_column}' not found.",
                "code": "MISSING_TARGET",
                "where": "analyze",
            },
        )

    original_row_count = df.height
    pre_sampled = df.height > settings.sample_rows
    if pre_sampled:
        df = df.sample(n=settings.sample_rows, seed=42)
        logger.info("Pre-sampled", original=original_row_count, sample=df.height)

    file_info = FileInfo(
        filename=file.filename or "upload",
        size_bytes=len(content),
        row_count=original_row_count,
        column_count=df.width,
        columns=df.columns,
    )

    return StreamingResponse(
        _stream(
            df, file_info, target_column, problem_type, pre_sampled,
            user_id=user_id, domain=domain,
            parent_analysis_id=parent_analysis_id, dropped_columns=requested,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
