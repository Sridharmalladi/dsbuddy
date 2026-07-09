"""Structured stage tracking for the /analyze SSE stream.

Each pipeline stage (scanning, profiling, graph, training, reasoning) emits a
"running" event on start and a "done"/"error" event on completion, each
carrying timestamps, duration, and optional metadata. This is what lets the
frontend render a real-time animated pipeline instead of a bare progress log.

The terminal events for the whole request (`step: "done"` with the full
result payload, `step: "error"` on a fatal failure) are left to the caller —
this module only tracks individual stages.
"""

import json
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Literal, Optional

StageStatus = Literal["running", "done", "error"]


@dataclass
class StageEvent:
    step: str
    status: StageStatus
    message: str
    started_at: str
    finished_at: Optional[str] = None
    duration_ms: Optional[float] = None
    error: Optional[str] = None
    metadata: dict[str, Any] = field(default_factory=dict)

    def to_sse(self) -> str:
        payload: dict[str, Any] = {
            "step": self.step,
            "status": self.status,
            "message": self.message,
            "started_at": self.started_at,
        }
        if self.finished_at is not None:
            payload["finished_at"] = self.finished_at
        if self.duration_ms is not None:
            payload["duration_ms"] = self.duration_ms
        if self.error is not None:
            payload["error"] = self.error
        if self.metadata:
            payload["metadata"] = self.metadata
        return f"data: {json.dumps(payload)}\n\n"


class StageTracker:
    """Tracks wall-clock timing for one pipeline stage and emits SSE events.

    Usage:
        stage = StageTracker("profiling", "Computing statistical profile...")
        yield stage.start()
        ...do the work...
        yield stage.done("Statistics computed", metadata={"columns": 12})
    """

    def __init__(self, step: str) -> None:
        self.step = step
        self._t0 = 0.0
        self._started_at = ""

    def start(self, message: str) -> str:
        self._t0 = time.perf_counter()
        self._started_at = datetime.now(timezone.utc).isoformat()
        return StageEvent(
            step=self.step, status="running", message=message, started_at=self._started_at
        ).to_sse()

    def done(self, message: str, metadata: Optional[dict[str, Any]] = None) -> str:
        return self._finish("done", message, metadata=metadata)

    def error(self, message: str, error: str) -> str:
        return self._finish("error", message, error=error)

    def _finish(
        self,
        status: StageStatus,
        message: str,
        *,
        error: Optional[str] = None,
        metadata: Optional[dict[str, Any]] = None,
    ) -> str:
        duration_ms = round((time.perf_counter() - self._t0) * 1000, 1)
        return StageEvent(
            step=self.step,
            status=status,
            message=message,
            started_at=self._started_at,
            finished_at=datetime.now(timezone.utc).isoformat(),
            duration_ms=duration_ms,
            error=error,
            metadata=metadata or {},
        ).to_sse()
