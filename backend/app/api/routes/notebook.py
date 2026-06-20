"""POST /generate-notebook — produces a runnable .ipynb from analysis context."""

from fastapi import APIRouter, HTTPException, Response, status
from loguru import logger

import anthropic

from app.models.requests import NotebookRequest
from app.models.responses import NotebookResponse
from app.services import notebook_generator

router = APIRouter(prefix="/generate-notebook", tags=["notebook"])


@router.post("", response_model=NotebookResponse, status_code=status.HTTP_200_OK)
async def generate_notebook(request: NotebookRequest) -> NotebookResponse:
    """Generate a Jupyter notebook (.ipynb) from an analysis summary and insights.

    Uses Sonnet (max_tokens=1500). Falls back to a minimal template if Sonnet's
    output cannot be parsed — the endpoint always returns a valid notebook.
    """
    logger.info("Notebook endpoint called", filename_hint=request.filename_hint)

    try:
        notebook_json, cell_count = notebook_generator.generate(
            context_summary=request.context_summary,
            context_insights=request.context_insights,
        )
    except anthropic.RateLimitError as exc:
        logger.warning("Anthropic rate limit hit during notebook generation")
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={"error": "Anthropic rate limit reached", "code": "RATE_LIMIT", "where": "notebook"},
        ) from exc
    except anthropic.APIStatusError as exc:
        logger.error("Notebook LLM error", status=exc.status_code, error=str(exc))
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={"error": "LLM unavailable", "code": "LLM_ERROR", "where": "notebook"},
        ) from exc
    except anthropic.APIConnectionError as exc:
        logger.error("Notebook LLM connection error", error=str(exc))
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={"error": "LLM connection failed", "code": "LLM_CONNECTION", "where": "notebook"},
        ) from exc

    logger.info("Notebook returned", cells=cell_count)
    return NotebookResponse(notebook_json=notebook_json, cell_count=cell_count)


@router.post("/download", status_code=status.HTTP_200_OK)
async def download_notebook(request: NotebookRequest) -> Response:
    """Same as POST /generate-notebook but streams the .ipynb file directly.

    The browser will prompt a file download named after filename_hint.
    """
    logger.info("Notebook download called", filename_hint=request.filename_hint)

    try:
        notebook_json, _ = notebook_generator.generate(
            context_summary=request.context_summary,
            context_insights=request.context_insights,
        )
    except anthropic.RateLimitError as exc:
        logger.warning("Anthropic rate limit hit during notebook download")
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={"error": "Anthropic rate limit reached", "code": "RATE_LIMIT", "where": "notebook/download"},
        ) from exc
    except anthropic.APIStatusError as exc:
        logger.error("Notebook download LLM error", status=exc.status_code, error=str(exc))
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={"error": "LLM unavailable", "code": "LLM_ERROR", "where": "notebook/download"},
        ) from exc
    except anthropic.APIConnectionError as exc:
        logger.error("Notebook download connection error", error=str(exc))
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={"error": "LLM connection failed", "code": "LLM_CONNECTION", "where": "notebook/download"},
        ) from exc

    safe_name = "".join(c if c.isalnum() or c in "-_" else "_" for c in request.filename_hint)
    filename = f"{safe_name}.ipynb"

    return Response(
        content=notebook_json,
        media_type="application/x-ipynb+json",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
