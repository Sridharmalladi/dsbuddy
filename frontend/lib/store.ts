import { create } from "zustand";
import { normalizeResponse } from "./normalize";
import type {
  AnalyzeResponse,
  AuthUser,
  ChatMessage,
  PendingUpload,
} from "./types";

interface AnalysisState {
  result: AnalyzeResponse | null;
  analysisId: string | null;
  sessionId: string | null;
  // Handoff from /upload to /pipeline — see PendingUpload for why this isn't persisted.
  pendingUpload: PendingUpload | null;
  setResult: (result: AnalyzeResponse, sessionId: string) => void;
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

interface AuthState {
  user: AuthUser | null;
  setUser: (user: AuthUser | null) => void;
}

type AppStore = AnalysisState & ChatState & GraphState & AuthState;

export const useAppStore = create<AppStore>((set) => ({
  // ── Analysis ────────────────────────────────────────────────────────────────
  result: null,
  analysisId: null,
  sessionId: null,
  pendingUpload: null,

  setResult: (result, sessionId) =>
    set({
      result: normalizeResponse(result),
      analysisId: result.analysis_id ?? null,
      sessionId,
    }),

  setPendingUpload: (upload) => set({ pendingUpload: upload }),
  clearPendingUpload: () => set({ pendingUpload: null }),

  clearResult: () =>
    set({ result: null, analysisId: null, sessionId: null }),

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

  // ── Auth ────────────────────────────────────────────────────────────────────
  user: null,
  setUser: (user) => set({ user }),
}));

if (process.env.NODE_ENV === "development" && typeof window !== "undefined") {
  (window as unknown as { __appStore: typeof useAppStore }).__appStore = useAppStore;
}
