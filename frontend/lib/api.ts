import type {
  AnalyzeResponse,
  ChatRequest,
  FullAnalysis,
  HealthResponse,
  HistoryAnalysis,
  ProblemType,
} from "./types";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
// All business routes are versioned server-side; /health stays unversioned.
const API_V1 = `${BASE_URL}/v1`;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly where: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let code = "UNKNOWN";
    let where = "unknown";
    let message = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      code = body.code ?? code;
      where = body.where ?? where;
      message = body.error ?? message;
    } catch {
      // body is not JSON — keep defaults
    }
    throw new ApiError(res.status, code, message, where);
  }
  return res.json() as Promise<T>;
}

// ── Public ─────────────────────────────────────────────────────────────────────

export async function checkHealth(): Promise<HealthResponse> {
  const res = await fetch(`${BASE_URL}/health`);
  return handleResponse<HealthResponse>(res);
}

// ── Protected ──────────────────────────────────────────────────────────────────

export type PipelineStageStep = "scanning" | "profiling" | "graph" | "training" | "reasoning";

export type StreamEvent =
  | {
      step: PipelineStageStep;
      status: "running" | "done" | "error";
      message: string;
      started_at: string;
      finished_at?: string;
      duration_ms?: number;
      error?: string;
      metadata?: Record<string, unknown>;
    }
  | { step: "done"; message: string; data: AnalyzeResponse }
  | { step: "error"; message: string };

export async function* analyzeDatasetStream(
  file: File,
  target_column: string,
  problem_type: ProblemType,
  domain?: string,
  whatIf?: { dropColumns: string[]; parentAnalysisId?: string | null }
): AsyncGenerator<StreamEvent> {
  const form = new FormData();
  form.append("file", file);
  form.append("target_column", target_column);
  form.append("problem_type", problem_type);
  if (domain) form.append("domain", domain);
  if (whatIf?.dropColumns.length) form.append("drop_columns", whatIf.dropColumns.join(","));
  if (whatIf?.parentAnalysisId) form.append("parent_analysis_id", whatIf.parentAnalysisId);

  const res = await fetch(`${API_V1}/analyze`, {
    method: "POST",
    credentials: "include",
    body: form,
  });

  if (!res.ok || !res.body) {
    let message = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      message = body.error ?? body.detail?.error ?? message;
    } catch { /* ignore */ }
    yield { step: "error", message };
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split("\n\n");
    buf = parts.pop() ?? "";
    for (const part of parts) {
      const line = part.trim();
      if (!line.startsWith("data: ")) continue;
      try {
        yield JSON.parse(line.slice(6)) as StreamEvent;
      } catch { /* malformed event, skip */ }
    }
  }
}

export type ChatStreamEvent =
  | { type: "delta"; text: string }
  | { type: "done"; remaining: number }
  | { type: "error"; message: string }
  | { type: "transform"; drop_columns: string[]; remaining: number };

export async function* sendChatMessageStream(
  payload: ChatRequest
): AsyncGenerator<ChatStreamEvent> {
  const res = await fetch(`${API_V1}/chat/stream`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok || !res.body) {
    let message = `HTTP ${res.status}`;
    try { const b = await res.json(); message = b.detail?.error ?? message; } catch { /* ignore */ }
    yield { type: "error", message };
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split("\n\n");
    buf = parts.pop() ?? "";
    for (const part of parts) {
      const line = part.trim();
      if (!line.startsWith("data: ")) continue;
      try { yield JSON.parse(line.slice(6)) as ChatStreamEvent; } catch { /* skip */ }
    }
  }
}

export async function listAnalyses(): Promise<HistoryAnalysis[]> {
  const res = await fetch(`${API_V1}/analyses`, { credentials: "include" });
  return handleResponse<HistoryAnalysis[]>(res);
}

export async function getAnalysis(id: string): Promise<FullAnalysis> {
  const res = await fetch(`${API_V1}/analyses/${id}`, { credentials: "include" });
  return handleResponse<FullAnalysis>(res);
}

export async function getChatHistory(analysisId: string): Promise<Array<{ role: string; content: string; created_at: string }>> {
  const res = await fetch(`${API_V1}/analyses/${analysisId}/chat`, { credentials: "include" });
  return handleResponse(res);
}
