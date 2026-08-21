import { create } from "zustand";
import { normalizeResponse } from "./normalize";
import type {
  AnalyzeResponse,
  ChatMessage,
  PendingUpload,
} from "./types";

interface AnalysisState {
  result: AnalyzeResponse | null;
  analysisId: string | null;
  // The first analysis in the current what-if thread — stays fixed while
  // analysisId moves to whatever the latest drop-column rerun produced.
  // Used as parent_analysis_id so history/the session switcher can group a
  // thread instead of listing each rerun as an unrelated row.
  rootAnalysisId: string | null;
  // Cumulative columns dropped so far in this thread — sent back to /chat
  // each turn so a new drop request merges with, not replaces, this list.
  droppedColumns: string[];
  sessionId: string | null;
  // Handoff from /upload to /pipeline — see PendingUpload for why this isn't persisted.
  pendingUpload: PendingUpload | null;
  setResult: (result: AnalyzeResponse, sessionId: string) => void;
  applyWhatIf: (result: AnalyzeResponse, droppedColumns: string[]) => void;
  // Reopening from history/the session switcher — unlike setResult, the
  // root of the thread isn't necessarily this row's own id (could be
  // reopening a what-if rerun mid-thread), so it's passed explicitly.
  hydrateSession: (
    result: AnalyzeResponse,
    opts: { analysisId: string | null; rootAnalysisId: string | null; droppedColumns: string[]; sessionId: string }
  ) => void;
  setPendingUpload: (upload: PendingUpload) => void;
  clearPendingUpload: () => void;
  clearResult: () => void;
}

interface ChatState {
  messages: ChatMessage[];
  messagesRemaining: number;
  isChatOpen: boolean;
  addMessage: (msg: ChatMessage) => void;
  setMessagesRemaining: (count: number) => void;
  setChatOpen: (open: boolean) => void;
  resetChat: () => void;
  loadHistory: (messages: ChatMessage[], remaining: number) => void;
}

interface GraphState {
  selectedFeature: string | null;
  setSelectedFeature: (feature: string | null) => void;
}

type AppStore = AnalysisState & ChatState & GraphState;

export const useAppStore = create<AppStore>((set) => ({
  // ── Analysis ────────────────────────────────────────────────────────────────
  result: null,
  analysisId: null,
  rootAnalysisId: null,
  droppedColumns: [],
  sessionId: null,
  pendingUpload: null,

  setResult: (result, sessionId) =>
    set({
      result: normalizeResponse(result),
      analysisId: result.analysis_id ?? null,
      rootAnalysisId: result.analysis_id ?? null,
      droppedColumns: [],
      sessionId,
    }),

  applyWhatIf: (result, droppedColumns) =>
    set({
      result: normalizeResponse(result),
      analysisId: result.analysis_id ?? null,
      droppedColumns,
    }),

  hydrateSession: (result, opts) =>
    set({
      result: normalizeResponse(result),
      analysisId: opts.analysisId,
      rootAnalysisId: opts.rootAnalysisId,
      droppedColumns: opts.droppedColumns,
      sessionId: opts.sessionId,
    }),

  setPendingUpload: (upload) => set({ pendingUpload: upload }),
  clearPendingUpload: () => set({ pendingUpload: null }),

  clearResult: () =>
    set({ result: null, analysisId: null, rootAnalysisId: null, droppedColumns: [], sessionId: null }),

  // ── Chat ────────────────────────────────────────────────────────────────────
  messages: [],
  messagesRemaining: 10,
  isChatOpen: false,

  addMessage: (msg) =>
    set((state) => ({ messages: [...state.messages, msg] })),

  setMessagesRemaining: (count) => set({ messagesRemaining: count }),

  setChatOpen: (open) => set({ isChatOpen: open }),

  resetChat: () => set({ messages: [], messagesRemaining: 10 }),

  loadHistory: (messages, remaining) =>
    set({ messages, messagesRemaining: remaining }),

  // ── Graph ───────────────────────────────────────────────────────────────────
  selectedFeature: null,
  setSelectedFeature: (feature) => set({ selectedFeature: feature }),
}));

if (process.env.NODE_ENV === "development" && typeof window !== "undefined") {
  (window as unknown as { __appStore: typeof useAppStore }).__appStore = useAppStore;
}
