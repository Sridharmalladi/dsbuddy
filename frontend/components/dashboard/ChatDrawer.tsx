"use client";

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { sendChatMessageStream, analyzeDatasetStream } from "@/lib/api";
import { useAppStore } from "@/lib/store";
import type { AnalyzeResponse, ProblemType } from "@/lib/types";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { MessageCircleIcon, SendIcon, AlertCircleIcon } from "lucide-react";
import { useIsMobile } from "@/lib/hooks";

// ── Helpers ────────────────────────────────────────────────────────────────────

function stripMarkdown(text: string): string {
  return text
    .replace(/#{1,6}\s+/g, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/`(.+?)`/g, "$1")
    .replace(/^\s*[-*]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .trim();
}

// ── Loading dots ───────────────────────────────────────────────────────────────

function LoadingDots() {
  return (
    <div className="flex items-center gap-1.5 py-1 px-0.5">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-1.5 w-1.5 rounded-full bg-muted-foreground/30 animate-bounce"
          style={{ animationDelay: `${i * 140}ms` }}
        />
      ))}
    </div>
  );
}

// ── Message bubble ─────────────────────────────────────────────────────────────

function MessageBubble({
  role,
  content,
  streaming,
}: {
  role: "user" | "assistant";
  content: string;
  streaming?: boolean;
}) {
  const isUser = role === "user";
  return (
    <div className={cn("flex gap-2.5 animate-fade-in-up", isUser ? "flex-row-reverse" : "flex-row")}>
      {/* Avatar */}
      <div
        className={cn(
          "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[9px] font-bold mt-0.5",
          isUser
            ? "bg-foreground text-background"
            : "bg-secondary text-muted-foreground border border-border"
        )}
      >
        {isUser ? "U" : "AI"}
      </div>

      {/* Bubble */}
      <div
        className={cn(
          "max-w-[80%] rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed",
          isUser
            ? "bg-foreground text-background rounded-tr-sm"
            : "bg-secondary text-foreground rounded-tl-sm border border-border/60"
        )}
      >
        {content || (streaming && <LoadingDots />)}
        {streaming && content && (
          <span className="inline-block w-0.5 h-3.5 bg-current ml-0.5 animate-pulse align-middle rounded-full" />
        )}
      </div>
    </div>
  );
}

// ── Suggestions ────────────────────────────────────────────────────────────────

const SUGGESTIONS = [
  "What's the biggest data quality issue?",
  "Which features matter most for the target?",
  "What model would you recommend and why?",
  "Are there any leakage risks I should know about?",
];

// ── Main ───────────────────────────────────────────────────────────────────────

interface ChatDrawerProps {
  result: AnalyzeResponse;
}

export function ChatDrawer({ result }: ChatDrawerProps) {
  const isMobile = useIsMobile();
  const {
    messages,
    messagesRemaining,
    isChatOpen,
    addMessage,
    setMessagesRemaining,
    setChatOpen,
    sessionId,
    analysisId,
    rootAnalysisId,
    droppedColumns,
    applyWhatIf,
  } = useAppStore();

  const [input, setInput] = useState("");
  const [streamingText, setStreamingText] = useState<string | null>(null);
  const [whatIfStatus, setWhatIfStatus] = useState<string | null>(null);
  // A drop request is matched on keyword + real column name, which can
  // false-positive on an ordinary question that happens to name a column
  // ("does accuracy drop when age increases") — confirm before actually
  // spending a real pipeline rerun on it.
  const [pendingDrop, setPendingDrop] = useState<string[] | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const isStreaming = streamingText !== null;
  const isBusy = isStreaming || whatIfStatus !== null || pendingDrop !== null;
  const bottomRef = useRef<HTMLDivElement>(null);
  const accRef = useRef("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingText, isChatOpen]);

  const availableColumns = useMemo(
    () => result.profile?.columns.map((c) => c.name) ?? [],
    [result.profile]
  );

  const contextSummary = [
    result.insights?.summary ?? `Dataset: ${result.file_info.filename}, ${result.file_info.row_count} rows, ${result.file_info.column_count} columns.`,
    result.profile ? `Columns: ${result.profile.columns.map(c => `${c.name} (${c.dtype}, ${c.missing_pct.toFixed(1)}% missing)`).slice(0, 15).join("; ")}` : "",
    result.model_scores?.length ? `Model scores: ${result.model_scores.map(m => { const e = Object.entries(m.metrics)[0]; return e ? `${m.model_name}: ${e[0]}=${(e[1]*100).toFixed(1)}%` : m.model_name; }).join(", ")}` : "",
  ].filter(Boolean).join("\n\n");

  const contextInsights = result.insights
    ? JSON.stringify({
        recommendations: result.insights.recommendations?.slice(0, 5),
        insights: result.insights.insights?.slice(0, 8),
        leakage_risk_columns: result.insights.leakage_risk_columns,
      })
    : undefined;

  // A what-if drop request doesn't get a prose reply — /chat detects it
  // deterministically (real column names + a drop keyword, see
  // chat_client.parse_drop_request) and hands back the full cumulative drop
  // list instead. This re-POSTs the original sample with that transform
  // applied and streams the real pipeline back into the same drawer.
  const runWhatIf = useCallback(async (dropColumns: string[]) => {
    const newlyDropped = dropColumns.slice(droppedColumns.length);
    const label = (newlyDropped.length ? newlyDropped : dropColumns).join(", ");
    setWhatIfStatus("Fetching original dataset…");

    try {
      const res = await fetch(`/samples/${result.file_info.filename}`);
      const blob = await res.blob();
      const file = new File([blob], result.file_info.filename, { type: "text/csv" });

      for await (const event of analyzeDatasetStream(
        file,
        result.target_column,
        result.problem_type as ProblemType,
        result.domain ?? undefined,
        { dropColumns, parentAnalysisId: rootAnalysisId ?? analysisId ?? undefined }
      )) {
        if (event.step === "done") {
          applyWhatIf(event.data, dropColumns);
          const best = event.data.model_scores?.find((m) => !m.is_baseline && !m.error);
          const metric = best ? Object.entries(best.metrics)[0] : null;
          addMessage({
            role: "assistant",
            content: best && metric
              ? `Dropped ${label} and reran it — best model now ${best.model_name} at ${(metric[1] * 100).toFixed(1)}% ${metric[0]}.`
              : `Dropped ${label} and reran the analysis.`,
          });
          setWhatIfStatus(null);
          return;
        }
        if (event.step === "error") {
          setErrorMsg(event.message);
          setWhatIfStatus(null);
          return;
        }
        setWhatIfStatus(event.message);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Couldn't rerun the analysis. Is the backend running?");
      setWhatIfStatus(null);
    }
  }, [result, droppedColumns, rootAnalysisId, analysisId, applyWhatIf, addMessage]);

  const sendMessage = useCallback(async (question: string) => {
    if (!question.trim() || isBusy || messagesRemaining <= 0) return;

    setErrorMsg(null);
    addMessage({ role: "user", content: question });
    setStreamingText("");
    accRef.current = "";

    try {
      for await (const event of sendChatMessageStream({
        session_id: sessionId ?? "default",
        question,
        context_summary: contextSummary,
        context_insights: contextInsights,
        analysis_id: analysisId ?? undefined,
        target_column: result.target_column,
        available_columns: availableColumns,
        already_dropped: droppedColumns,
      })) {
        if (event.type === "delta") {
          accRef.current += event.text;
          setStreamingText(accRef.current);
        } else if (event.type === "done") {
          addMessage({ role: "assistant", content: stripMarkdown(accRef.current) });
          setStreamingText(null);
          setMessagesRemaining(event.remaining);
        } else if (event.type === "error") {
          setErrorMsg(event.message);
          setStreamingText(null);
        } else if (event.type === "transform") {
          setStreamingText(null);
          setMessagesRemaining(event.remaining);
          setPendingDrop(event.drop_columns);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Connection error. Is the backend running?");
      setStreamingText(null);
    }
  }, [isBusy, messagesRemaining, sessionId, contextSummary, contextInsights, addMessage, setMessagesRemaining, analysisId, result.target_column, availableColumns, droppedColumns]);

  function confirmDrop() {
    if (!pendingDrop) return;
    const cols = pendingDrop;
    setPendingDrop(null);
    runWhatIf(cols);
  }

  function cancelDrop() {
    setPendingDrop(null);
    addMessage({ role: "assistant", content: "Okay — leaving the columns as they are." });
  }

  function handleSend() {
    const q = input.trim();
    if (!q) return;
    setInput("");
    sendMessage(q);
    textareaRef.current?.focus();
  }

  const exhausted = messagesRemaining <= 0;

  return (
    <>
      {/* Floating trigger */}
      <button
        onClick={() => setChatOpen(true)}
        className="fixed bottom-6 right-6 z-40 flex items-center gap-2 rounded-full bg-foreground px-4 py-2.5 text-xs font-semibold text-background shadow-lg hover:opacity-85 active:scale-[0.97] transition-all cursor-pointer"
      >
        <MessageCircleIcon className="h-3.5 w-3.5" />
        Ask AI
        {messagesRemaining > 0 && (
          <>
            <span className="w-px h-3 bg-background/20 mx-0.5" />
            <span className="opacity-60 font-normal">{messagesRemaining} left</span>
          </>
        )}
      </button>

      <Sheet open={isChatOpen} onOpenChange={setChatOpen}>
        <SheetContent
          side={isMobile ? "bottom" : "right"}
          className={cn(
            "flex flex-col p-0 gap-0 bg-background border-border",
            isMobile ? "h-[82vh] rounded-t-2xl" : "w-full sm:max-w-[420px]"
          )}
        >
          {/* Header */}
          <SheetHeader className="px-5 py-4 border-b border-border shrink-0">
            <div className="flex items-center justify-between">
              <SheetTitle className="text-sm font-semibold text-foreground">
                Ask about your data
              </SheetTitle>
              <span className={cn(
                "text-[11px] font-medium px-2 py-0.5 rounded-full border",
                exhausted
                  ? "border-destructive/30 text-destructive bg-destructive/5"
                  : "border-border text-muted-foreground bg-secondary/50"
              )}>
                {messagesRemaining} / 10
              </span>
            </div>
            <p className="text-[12px] text-muted-foreground text-left truncate">
              {result.file_info.filename} · {result.file_info.row_count.toLocaleString()} rows
            </p>
          </SheetHeader>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4 min-h-0">
            {messages.length === 0 ? (
              <div className="space-y-5 animate-fade-in-up">
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Ask anything about this dataset — data quality, which features matter, what model to use, or why certain values look off.
                </p>
                <div className="space-y-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      onClick={() => sendMessage(s)}
                      disabled={isBusy || exhausted}
                      className="w-full text-left rounded-lg border border-border/70 px-3.5 py-2.5 text-[13px] text-muted-foreground hover:border-foreground/20 hover:text-foreground hover:bg-secondary/50 transition-all disabled:opacity-40 cursor-pointer"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {messages.map((msg, i) => (
                  <MessageBubble key={i} role={msg.role} content={msg.content} />
                ))}
                {streamingText !== null && (
                  <MessageBubble role="assistant" content={stripMarkdown(streamingText)} streaming />
                )}
                {whatIfStatus !== null && (
                  <MessageBubble role="assistant" content={whatIfStatus} streaming />
                )}
                {pendingDrop !== null && (
                  <div className="flex gap-2.5 animate-fade-in-up">
                    <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[9px] font-bold mt-0.5 bg-secondary text-muted-foreground border border-border">
                      AI
                    </div>
                    <div className="max-w-[80%] rounded-xl rounded-tl-sm border border-border/60 bg-secondary text-foreground px-3.5 py-2.5 text-[13px] leading-relaxed space-y-2.5">
                      <p className="text-foreground">
                        Drop{" "}
                        <span className="font-mono text-[12px]">
                          {pendingDrop.slice(droppedColumns.length).join(", ") || pendingDrop.join(", ")}
                        </span>{" "}
                        and rerun the analysis?
                      </p>
                      <div className="flex gap-2">
                        <button
                          onClick={confirmDrop}
                          className="rounded-md bg-foreground text-background px-3 py-1.5 text-xs font-semibold hover:opacity-85 active:scale-[0.97] transition-all cursor-pointer"
                        >
                          Rerun
                        </button>
                        <button
                          onClick={cancelDrop}
                          className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-background transition-all cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            {errorMsg && (
              <div className="flex items-start gap-2.5 rounded-lg border border-destructive/20 bg-destructive/5 px-3.5 py-3 text-xs text-destructive">
                <AlertCircleIcon className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                {errorMsg}
              </div>
            )}

            {exhausted && messages.length > 0 && (
              <p className="text-center text-[11px] text-muted-foreground pt-2 pb-1">
                All 10 messages used. Start a new analysis to continue.
              </p>
            )}

            <div ref={bottomRef} />
          </div>

          {/* Input */}
          <div className="px-5 py-4 border-t border-border shrink-0">
            <div className="flex items-end gap-2">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                disabled={exhausted || isBusy}
                placeholder={exhausted ? "No messages remaining" : "Ask about this dataset… (try “what if I drop x”)"}
                rows={2}
                className="flex-1 resize-none rounded-lg border border-border bg-secondary/40 px-3.5 py-2.5 text-[13px] text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-ring focus:border-foreground/20 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              />
              <button
                onClick={handleSend}
                disabled={!input.trim() || exhausted || isBusy}
                className="h-10 w-10 shrink-0 flex items-center justify-center rounded-lg bg-foreground text-background hover:opacity-85 active:scale-[0.95] transition-all disabled:opacity-25 cursor-pointer"
                aria-label="Send"
              >
                <SendIcon className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mt-2 text-[10px] text-muted-foreground/60">Shift + Enter for new line</p>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
