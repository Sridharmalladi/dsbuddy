import { getAnalysis } from "./api";
import type { AnalyzeResponse, ChatMessage, FullAnalysis } from "./types";

interface OpenAnalysisActions {
  hydrateSession: (
    result: AnalyzeResponse,
    opts: { analysisId: string | null; rootAnalysisId: string | null; droppedColumns: string[]; sessionId: string }
  ) => void;
  resetChat: () => void;
  loadHistory: (messages: ChatMessage[], remaining: number) => void;
}

/**
 * Reopen a past analysis (from /history or the session switcher) into the
 * live dashboard/chat state. Shared so both call sites restore lineage
 * (rootAnalysisId, droppedColumns) the same way instead of drifting apart.
 */
export async function openAnalysis(id: string, actions: OpenAnalysisActions): Promise<void> {
  const full: FullAnalysis = await getAnalysis(id);

  // full_result is absent only for rows saved before it existed — fall back
  // to the older partial reconstruction so those stay openable too.
  const analyzeResult: AnalyzeResponse = full.full_result ?? {
    file_info: {
      filename: full.filename,
      size_bytes: 0,
      row_count: full.row_count,
      column_count: full.column_count,
      columns: [],
    },
    target_column: full.target_column,
    problem_type: full.problem_type,
    domain: full.domain,
    profile: null,
    graph: full.graph,
    semantic_labels: null,
    insights: full.full_insights,
    model_scores: [],
    leakage_evidence: [],
    preview_rows: [],
    analysis_id: full.id,
  };

  actions.resetChat();
  actions.hydrateSession(analyzeResult, {
    analysisId: full.id,
    rootAnalysisId: full.parent_analysis_id ?? full.id,
    droppedColumns: full.dropped_columns ?? [],
    sessionId: `history_${id}`,
  });

  if (full.chat_history?.length) {
    const userCount = full.chat_history.filter((m) => m.role === "user").length;
    actions.loadHistory(
      full.chat_history.map((m) => ({ role: m.role as "user" | "assistant", content: m.content })),
      Math.max(0, 10 - userCount)
    );
  }
}
