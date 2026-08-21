"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAppStore } from "@/lib/store";
import { analyzeDatasetStream, type PipelineStageStep } from "@/lib/api";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AlertCircleIcon, CheckIcon, Loader2Icon } from "lucide-react";
import { cn } from "@/lib/utils";

const STAGES: { key: PipelineStageStep; title: string; desc: string }[] = [
  { key: "scanning", title: "Column labeling", desc: "Claude tags what each column actually is." },
  { key: "profiling", title: "Statistical profile", desc: "Mean, skew, outliers, missing values, mutual information." },
  { key: "graph", title: "Feature graph", desc: "Correlation and mutual information across every feature." },
  { key: "training", title: "Baseline models", desc: "Logistic regression, random forest, gradient boosting — scored on a held-out test set." },
  { key: "reasoning", title: "AI reasoning", desc: "Claude reads the profile and writes the findings." },
];

type StageStatus = "pending" | "running" | "done" | "error";

interface StageState {
  status: StageStatus;
  message: string;
  duration_ms?: number;
}

const INITIAL_STATE: Record<PipelineStageStep, StageState> = {
  scanning: { status: "pending", message: "" },
  profiling: { status: "pending", message: "" },
  graph: { status: "pending", message: "" },
  training: { status: "pending", message: "" },
  reasoning: { status: "pending", message: "" },
};

export default function PipelinePage() {
  const router = useRouter();
  // Snapshot once at mount — a *reactive* subscription here would re-run the
  // effect below when clearPendingUpload() fires on completion (null is a
  // new dependency value), and its own no-upload guard would then redirect
  // to /upload, racing the /dashboard push. This local copy is immune.
  const [pendingUpload] = useState(() => useAppStore.getState().pendingUpload);
  const setResult = useAppStore((s) => s.setResult);
  const clearPendingUpload = useAppStore((s) => s.clearPendingUpload);

  const [stages, setStages] = useState(INITIAL_STATE);
  const [logLines, setLogLines] = useState<string[]>([]);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [phase, setPhase] = useState<"running" | "done">("running");
  const [fatalError, setFatalError] = useState<string | null>(null);
  const startedRef = useRef(false);
  const startTimeRef = useRef(0);

  useEffect(() => {
    if (!pendingUpload) {
      router.replace("/upload");
      return;
    }
    if (startedRef.current) return; // guard React StrictMode double-invoke
    startedRef.current = true;
    startTimeRef.current = performance.now();

    const tick = setInterval(() => {
      setElapsedMs(performance.now() - startTimeRef.current);
    }, 100);

    function log(line: string) {
      const s = ((performance.now() - startTimeRef.current) / 1000).toFixed(1);
      setLogLines((prev) => [...prev, `[${s}s] ${line}`]);
    }

    (async () => {
      try {
        for await (const event of analyzeDatasetStream(
          pendingUpload.file,
          pendingUpload.target_column,
          pendingUpload.problem_type,
          pendingUpload.domain
        )) {
          if (event.step === "done") {
            clearInterval(tick);
            log("Analysis complete");
            setPhase("done");
            setTimeout(() => {
              setResult(event.data, `session_${Date.now()}`);
              clearPendingUpload();
              router.push("/dashboard");
            }, 1100);
            return;
          }
          if (event.step === "error") {
            clearInterval(tick);
            setFatalError(event.message || "Analysis failed.");
            return;
          }
          setStages((prev) => ({
            ...prev,
            [event.step]: {
              status: event.status,
              message: event.message,
              duration_ms: event.duration_ms,
            },
          }));
          log(`${STAGES.find((s) => s.key === event.step)?.title ?? event.step} — ${event.message}`);
        }
      } catch (err) {
        clearInterval(tick);
        setFatalError(err instanceof Error ? err.message : "Something went wrong. Is the backend running?");
      }
    })();

    return () => clearInterval(tick);
    // pendingUpload is a one-time snapshot (see useState initializer above) —
    // deliberately empty deps, this effect must run exactly once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!pendingUpload) return null;

  const doneCount = STAGES.filter((s) => stages[s.key].status === "done").length;
  const activeIdx = STAGES.findIndex((s) => stages[s.key].status === "running");
  const currentIdx = phase === "done" ? STAGES.length - 1 : activeIdx === -1 ? Math.max(0, doneCount - 1) : activeIdx;
  const progressPct = phase === "done" ? 100 : (doneCount / STAGES.length) * 100;
  const current = STAGES[Math.min(currentIdx, STAGES.length - 1)];

  return (
    <div className="min-h-dvh bg-background flex flex-col">
      <nav className="flex items-center justify-between px-6 sm:px-8 py-4 border-b border-border sticky top-0 z-30 bg-background/95 backdrop-blur-sm">
        <Logo iconSize={20} />
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono text-muted-foreground truncate max-w-[200px] hidden sm:inline">
            {pendingUpload.file.name}
          </span>
          <ThemeToggle />
        </div>
      </nav>

      {fatalError ? (
        <div className="flex-1 flex items-center justify-center px-6 py-16">
          <div className="w-full max-w-md">
            <h1 className="text-2xl font-bold tracking-tight mb-6">Analysis failed</h1>
            <div className="flex items-start gap-2.5 rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive mb-4">
              <AlertCircleIcon className="h-4 w-4 mt-0.5 shrink-0" />
              {fatalError}
            </div>
            <Link href="/upload" className="text-sm text-muted-foreground hover:text-foreground underline underline-offset-2">
              ← Back to upload
            </Link>
          </div>
        </div>
      ) : (
        <div className="flex-1 px-6 py-12 sm:py-16">
          <div className="mx-auto max-w-4xl">
            {/* Header */}
            <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
              <span className="text-xs font-bold uppercase tracking-wider text-brand-text">
                {phase === "done" ? "Complete" : `Step ${currentIdx + 1} of ${STAGES.length}`}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary/60 px-2.5 py-1 text-xs font-mono font-semibold text-foreground tabular-nums">
                {phase === "running" && (
                  <span className="h-1.5 w-1.5 rounded-full bg-brand animate-pulse-dot" />
                )}
                {(elapsedMs / 1000).toFixed(1)}s
              </span>
            </div>
            <h1 key={current.key} className="font-heading text-3xl font-extrabold tracking-tight mb-2 animate-fade-in-up">
              {phase === "done" ? "Analysis complete" : current.title}
            </h1>
            <p key={`${current.key}-desc`} className="text-sm text-muted-foreground mb-8 max-w-lg animate-fade-in-up animation-delay-100">
              {phase === "done" ? "Every stage finished clean. Opening your dashboard next." : current.desc}
            </p>

            {/* Horizontal station flow */}
            <div className="relative mb-2">
              <div className="absolute top-[15px] left-0 right-0 h-px bg-border" />
              <div
                className="absolute top-[15px] left-0 h-px bg-brand transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
              <div className="flex justify-between relative">
                {STAGES.map((stage, i) => {
                  const st = stages[stage.key].status;
                  const done = st === "done" || phase === "done";
                  const active = st === "running" && phase !== "done";
                  return (
                    <div key={stage.key} className="flex flex-col items-center gap-2 flex-1 min-w-0">
                      <div
                        className={cn(
                          "flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full transition-colors",
                          done && "bg-green-500 text-white",
                          active && "bg-brand text-white shadow-[0_0_0_5px_var(--brand-soft)]",
                          !done && !active && "bg-secondary border-2 border-border text-muted-foreground"
                        )}
                      >
                        {done ? (
                          <CheckIcon className="h-3.5 w-3.5" />
                        ) : active ? (
                          <Loader2Icon className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <span className="text-[10px] font-bold">{i + 1}</span>
                        )}
                      </div>
                      <span className="text-[9px] text-muted-foreground font-semibold text-center leading-tight">
                        {stage.title.split(" ")[0]}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Log + readout */}
            <div className="grid sm:grid-cols-[1fr_260px] gap-4 my-10">
              <div className="rounded border border-border bg-secondary/40 p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-soft mb-2.5">
                  Data stream
                </p>
                <div className="font-mono text-[12.5px] leading-relaxed h-[200px] overflow-y-auto flex flex-col gap-2">
                  {logLines.map((line, i) => (
                    <p
                      key={i}
                      className={cn(
                        "m-0 break-words transition-colors",
                        i === logLines.length - 1 ? "text-foreground font-semibold" : "text-muted-foreground"
                      )}
                    >
                      {line}
                    </p>
                  ))}
                </div>
              </div>
              <div className="rounded border border-border bg-secondary/40 p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-soft mb-2.5">
                  Live readout
                </p>
                <div className="rounded border border-border bg-background px-3 py-2.5 mb-3">
                  <p className="text-xs font-mono text-brand-text leading-snug">
                    {phase === "done" ? "Ready to view" : current.desc}
                  </p>
                </div>
                <div className="flex justify-between text-[11px] mb-2">
                  <span className="text-muted-soft">File</span>
                  <span className="font-semibold truncate max-w-[140px]">{pendingUpload.file.name}</span>
                </div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-muted-soft">Size</span>
                  <span className="font-semibold">{(pendingUpload.file.size / 1024).toFixed(0)} KB</span>
                </div>
              </div>
            </div>

            {/* Full breakdown */}
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-soft mb-3">Full breakdown</p>
            <div className="flex flex-col">
              {STAGES.map((stage) => {
                const state = stages[stage.key];
                const isDone = state.status === "done" || phase === "done";
                const isRunning = state.status === "running" && phase !== "done";
                const isError = state.status === "error";

                return (
                  <div key={stage.key} className="flex items-center gap-4 py-4 border-b border-border last:border-0">
                    <div
                      className={cn(
                        "flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors",
                        isDone && "bg-green-500 text-white",
                        isRunning && "bg-brand text-white shadow-[0_0_0_6px_var(--brand-soft)]",
                        isError && "bg-destructive text-destructive-foreground",
                        !isDone && !isRunning && !isError && "bg-secondary border-2 border-border text-muted-foreground"
                      )}
                    >
                      {isDone && <CheckIcon className="h-4 w-4" />}
                      {isRunning && <Loader2Icon className="h-4 w-4 animate-spin" />}
                      {isError && <AlertCircleIcon className="h-4 w-4" />}
                      {!isDone && !isRunning && !isError && (
                        <span className="text-[13px] font-bold">{STAGES.indexOf(stage) + 1}</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-bold">{stage.title}</p>
                      <p className="text-xs text-muted-foreground truncate">{state.message || stage.desc}</p>
                    </div>
                    {isDone && state.duration_ms != null && (
                      <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                        {(state.duration_ms / 1000).toFixed(1)}s
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {phase === "done" && (
              <div className="mt-8 rounded-lg border border-green-500/30 bg-green-500/5 px-6 py-5 flex items-center gap-3.5">
                <span className="h-9 w-9 rounded-full bg-green-500 text-white flex items-center justify-center shrink-0">
                  <CheckIcon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold">Analysis complete</p>
                  <p className="text-xs text-muted-foreground">Opening your dashboard…</p>
                </div>
                <Loader2Icon className="h-4 w-4 animate-spin text-muted-foreground shrink-0" />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
