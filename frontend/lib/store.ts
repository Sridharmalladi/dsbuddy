import { create } from "zustand";
import { normalizeResponse } from "./normalize";
import type {
  AnalyzeResponse,
  AuthUser,
  ChatMessage,
  UploadStep,
} from "./types";

interface AnalysisState {
  result: AnalyzeResponse | null;
  analysisId: string | null;
  sessionId: string | null;
  uploadStep: UploadStep;
  setResult: (result: AnalyzeResponse, sessionId: string) => void;
  setUploadStep: (step: UploadStep) => void;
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
  uploadStep: "idle",

  setResult: (result, sessionId) =>
    set({
      result: normalizeResponse(result),
      analysisId: result.analysis_id ?? null,
      sessionId,
      uploadStep: "done",
    }),

  setUploadStep: (step) => set({ uploadStep: step }),

  clearResult: () =>
    set({ result: null, analysisId: null, sessionId: null, uploadStep: "idle" }),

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
  (window as any).__appStore = useAppStore;
}
