"""POST /analyze — file upload and incremental analysis pipeline."""

from typing import Annotated, Optional

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status
from loguru import logger

from app.core.config import settings
from app.models.requests import ProblemType
from app.models.responses import AnalyzeResponse, FileInfo
import anthropic

from app.services.file_loader import load_dataframe
from app.services import semantic_scanner as scanner_svc
from app.services import profiler as profiler_svc
from app.services import graph_builder as graph_svc
from app.services import llm_client

router = APIRouter(prefix="/analyze", tags=["analyze"])


@router.post("", response_model=AnalyzeResponse, status_code=status.HTTP_200_OK)
async def analyze(
    file: Annotated[UploadFile, File(description="CSV, XLSX, or Parquet dataset")],
    target_column: Annotated[str, Form(description="Name of the prediction target column")],
    problem_type: Annotated[ProblemType, Form()] = ProblemType.unknown,
    domain: Annotated[Optional[str], Form(description="Optional domain hint (e.g. 'finance')")] = None,
) -> AnalyzeResponse:
    """Accept a dataset upload and return basic file metadata.

    Validates format, size, and column count before touching any data.
    """
    logger.info(
        "Analyze request received",
        filename=file.filename,
        target_column=target_column,
        problem_type=problem_type,
        domain=domain,
    )

    content = await file.read()

    try:
        df = load_dataframe(content, file.filename or "upload")
    except ValueError as exc:
        logger.warning("File validation failed", error=str(exc))
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"error": str(exc), "code": "INVALID_FILE", "where": "file_loader"},
        ) from exc
    except RuntimeError as exc:
        logger.error("File parse error", error=str(exc))
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"error": str(exc), "code": "PARSE_ERROR", "where": "file_loader"},
        ) from exc

    if target_column not in df.columns:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "error": f"Target column '{target_column}' not found in dataset.",
                "code": "MISSING_TARGET",
                "where": "analyze",
            },
        )

    # Sample once here so profiler, graph builder, and scanner all operate on
    # the same reduced frame. Without this the graph builder (which has no
    # internal sampling) would run O(N² × full_rows) pairwise correlations.
    original_row_count = df.height
    pre_sampled = df.height > settings.sample_rows
    if pre_sampled:
        df = df.sample(n=settings.sample_rows, seed=42)
        logger.info(
            "Pre-sampled dataset for analysis",
            original_rows=original_row_count,
            sample_rows=df.height,
        )

    file_info = FileInfo(
        filename=file.filename or "upload",
        size_bytes=len(content),
        row_count=original_row_count,
        column_count=df.width,
        columns=df.columns,
    )

    semantic_labels = scanner_svc.scan(df)
    data_profile = profiler_svc.profile(df, target_column, problem_type, pre_sampled=pre_sampled)
    feature_graph = graph_svc.build_graph(df, target_column)

    agentic_insights = None
    try:
        agentic_insights = llm_client.reason(
            profile=data_profile,
            graph=feature_graph,
            semantic_labels=semantic_labels,
            target_column=target_column,
            problem_type=problem_type,
        )
    except anthropic.RateLimitError as exc:
        logger.warning("Anthropic rate limit hit during reasoning — insights skipped")
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={"error": "Anthropic rate limit reached", "code": "RATE_LIMIT", "where": "llm_client"},
        ) from exc
    except (anthropic.APIStatusError, anthropic.APIConnectionError) as exc:
        logger.warning("Agentic reasoning skipped due to API error", error=str(exc))
    except ValueError as exc:
        logger.error("Agentic reasoning JSON parse failed after retry", error=str(exc))
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"error": str(exc), "code": "INSIGHTS_PARSE_ERROR", "where": "llm_client"},
        ) from exc

    logger.info("Analyze complete", filename=file_info.filename, rows=df.height, cols=df.width)
    return AnalyzeResponse(
        file_info=file_info,
        semantic_labels=semantic_labels,
        profile=data_profile,
        graph=feature_graph,
        insights=agentic_insights,
    )
