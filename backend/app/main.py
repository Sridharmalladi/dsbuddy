"""FastAPI application entry point."""

import uuid
from contextlib import asynccontextmanager
from typing import AsyncGenerator

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from loguru import logger

from app.api.routes import analyze as analyze_router
from app.api.routes import analyses as analyses_router
from app.api.routes import chat as chat_router
from app.core import errors as error_handlers
from app.core.config import settings
from app.core.logging import configure_logging
from app.core.redis_client import get_redis


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Run startup / shutdown hooks."""
    configure_logging(debug=settings.debug)
    logger.info("Data Science Buddy API starting up", version=settings.app_version)
    routes = [f"{m} {r.path}" for r in app.routes for m in getattr(r, "methods", [])]
    logger.info("Registered routes", routes=routes)
    yield
    logger.info("Data Science Buddy API shutting down")


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    lifespan=lifespan,
)

# Global exception handlers must be registered before routers
error_handlers.register(app)

app.add_middleware(
    CORSMiddleware,
    # Explicit origins required — browsers reject "*" once allow_credentials=True.
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(analyze_router.router, prefix=settings.api_prefix)
app.include_router(analyses_router.router, prefix=settings.api_prefix)
app.include_router(chat_router.router, prefix=settings.api_prefix)


@app.middleware("http")
async def request_id_middleware(request: Request, call_next: object) -> Response:
    """Attach a unique request ID to every inbound request for tracing."""
    request_id = str(uuid.uuid4())
    request.state.request_id = request_id
    with logger.contextualize(request_id=request_id):
        response: Response = await call_next(request)  # type: ignore[arg-type]
    response.headers["X-Request-ID"] = request_id
    return response


@app.get("/health", tags=["meta"])
async def health() -> dict[str, str]:
    """Liveness probe — always returns ok when the process is up. No dependency
    checks here; use /health/ready for that. Kept deliberately fast and side-effect-free."""
    return {"status": "ok", "version": settings.app_version}


@app.get("/health/ready", tags=["meta"])
async def readiness() -> JSONResponse:
    """Readiness probe — checks the dependencies the service actually needs.

    Redis being unreachable is non-fatal (chat rate limiting and message
    counts fall back to in-memory state). Missing Supabase or Anthropic
    config is fatal — the service can't do its job without them.
    """
    checks: dict[str, str] = {}

    checks["redis"] = "ok" if get_redis() is not None else "unreachable"

    checks["anthropic_api_key"] = "configured" if settings.anthropic_api_key else "missing"

    if settings.supabase_url and settings.supabase_service_key:
        checks["supabase"] = "configured"
    else:
        checks["supabase"] = "not_configured"

    fatal = checks["anthropic_api_key"] == "missing" or checks["supabase"] == "not_configured"
    degraded = checks["redis"] == "unreachable"

    status_value = "not_ready" if fatal else ("degraded" if degraded else "ready")
    status_code = 503 if fatal else 200

    return JSONResponse(status_code=status_code, content={"status": status_value, "checks": checks})
