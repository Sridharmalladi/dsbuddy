"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { analyzeDatasetStream } from "@/lib/api";
import { useAppStore } from "@/lib/store";
import type { ProblemType, UploadStep } from "@/lib/types";
import { DropZone } from "@/components/upload/DropZone";
import { ProgressStepper } from "@/components/upload/ProgressStepper";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertCircleIcon, Loader2Icon } from "lucide-react";
import Link from "next/link";
import { ThemeToggle } from "@/components/ThemeToggle";
import { UserNav } from "@/components/UserNav";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/Logo";

const SSE_STEP_MAP: Record<string, UploadStep> = {
  scanning: "scanning", scanning_done: "scanning",
  profiling: "profiling", profiling_done: "profiling",
  graph: "graph", graph_done: "graph",
  training: "training", training_done: "training",
  reasoning: "reasoning",
  done: "done", error: "error",
};

const PROBLEM_TYPES: { value: ProblemType; label: string }[] = [
  { value: "classification", label: "Classification" },
  { value: "regression", label: "Regression" },
  { value: "clustering", label: "Clustering" },
  { value: "unknown", label: "Auto-detect" },
];

const PIPELINE_STEPS = [
  {
    label: "Column labeling",
    desc: "Claude identifies each column's semantic type — age, monetary, category, identifier, date…",
  },
  {
    label: "Statistical profile",
    desc: "Mean, std, quartiles, skew, outliers, missing values, mutual information — per column.",
  },
  {
    label: "Feature graph",
    desc: "Pearson correlation + mutual information across all numeric features.",
  },
  {
    label: "Baseline models",
    desc: "Logistic regression, random forest, gradient boosting — 3-fold cross-validation each.",
  },
  {
    label: "AI analysis",
    desc: "Claude reviews the profile and flags data quality issues, leakage risks, and what to fix.",
  },
];

const SAMPLES = [
  { id: "spotify", name: "Spotify Tracks 2024",       tag: "Classification", filename: "spotify_tracks_2024.csv",    target: "hit",             type: "classification" as ProblemType, domain: "Music" },
  { id: "nba",     name: "NBA Player Stats 2023–24",  tag: "Regression",     filename: "nba_stats_2024.csv",          target: "salary_millions", type: "regression"     as ProblemType, domain: "Sports" },
  { id: "mh",      name: "Mental Health in Tech",     tag: "Classification", filename: "mental_health_tech_2023.csv", target: "treatment",       type: "classification" as ProblemType, domain: "Healthcare" },
];

export default function UploadPage() {
  const router = useRouter();
  const { setResult, setUploadStep, uploadStep } = useAppStore();

  const [file, setFile] = useState<File | null>(null);
  const [targetColumn, setTargetColumn] = useState("");
  const [problemType, setProblemType] = useState<ProblemType>("unknown");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [liveMessage, setLiveMessage] = useState("");
  const [loadingSample, setLoadingSample] = useState<string | null>(null);

  const runAnalysis = useCallback(
    async (f: File, target: string, ptype: ProblemType, domain: string) => {
      setIsRunning(true);
      setErrorMessage(null);
      setLiveMessage("");
      setUploadStep("uploading");
      try {
        for await (const event of analyzeDatasetStream(f, target, ptype, domain || undefined)) {
          if (event.step === "done") {
            setUploadStep("done");
            setResult(event.data, `session_${Date.now()}`);
            router.push("/dashboard");
            return;
          } else if (event.step === "error") {
            setErrorMessage(event.message || "Analysis failed.");
            setUploadStep("error");
            return;
          } else {
            setUploadStep(SSE_STEP_MAP[event.step] ?? "uploading");
            setLiveMessage(event.message ?? "");
          }
        }
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Something went wrong. Is the backend running?");
        setUploadStep("error");
      } finally {
        setIsRunning(false);
      }
    },
    [router, setResult, setUploadStep]
  );

  async function handleSampleClick(sample: typeof SAMPLES[0]) {
    if (isRunning || loadingSample) return;
    setLoadingSample(sample.id);
    try {
      const res = await fetch(`/samples/${sample.filename}`);
      const blob = await res.blob();
      const f = new File([blob], sample.filename, { type: "text/csv" });
      setFile(f);
      setTargetColumn(sample.target);
      setProblemType(sample.type);
      runAnalysis(f, sample.target, sample.type, sample.domain);
    } catch {
      setErrorMessage("Could not load sample file.");
    } finally {
      setLoadingSample(null);
    }
  }

  const canSubmit = file !== null && targetColumn.trim() !== "" && !isRunning;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    runAnalysis(file!, targetColumn, problemType, "");
  }

  const showProgress = uploadStep !== "idle" && uploadStep !== "error";

  return (
    <div className="min-h-dvh bg-background flex flex-col">

      {/* ── Nav ── */}
      <nav className="flex items-center justify-between px-6 sm:px-8 py-4 border-b border-border sticky top-0 z-30 bg-background/95 backdrop-blur-sm">
        <Link href="/">
          <Logo iconSize={20} />
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <UserNav />
          <a
            href="#upload-form"
            className="ml-1 rounded-md bg-foreground px-3.5 py-1.5 text-xs font-medium text-background hover:opacity-80 transition-opacity"
          >
            Get started
          </a>
        </div>
      </nav>

      {/* ── Body: two-column split ── */}
      <div className="flex-1 flex flex-col lg:flex-row">

        {/* ── Left — hero + pipeline ── */}
        <div className="lg:w-[52%] flex flex-col justify-center px-8 py-16 lg:px-14 lg:py-20 lg:border-r border-border">

          <div className="animate-fade-in-up">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground mb-4">
              Dataset analysis
            </p>
            <h1 className="text-4xl sm:text-5xl font-bold leading-[1.08] tracking-tight text-foreground mb-5">
              From raw CSV<br />
              <span className="text-foreground/40">to clear insight.</span>
            </h1>
            <p className="text-base text-muted-foreground leading-relaxed max-w-md">
              Upload a CSV, XLSX, or Parquet file. Get a full statistical profile, trained baseline models, and AI findings — no code required.
            </p>
          </div>

          {/* Pipeline timeline — signature element */}
          <div className="mt-12 animate-fade-in-up animation-delay-150">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground mb-7">
              What happens to your data
            </p>
            <div className="relative">
              {/* Connecting line */}
              <div className="absolute left-[8px] top-2 bottom-2 w-px bg-border" />

              <div className="space-y-0">
                {PIPELINE_STEPS.map((step, i) => (
                  <div key={step.label} className="relative flex gap-5 pb-6 last:pb-0 group">
                    {/* Step node */}
                    <div className="relative z-10 mt-[3px] h-[18px] w-[18px] rounded-full border-2 border-border bg-background flex items-center justify-center shrink-0 transition-colors group-hover:border-foreground/30">
                      <div className="h-[6px] w-[6px] rounded-full bg-border group-hover:bg-foreground/30 transition-colors" />
                    </div>

                    <div className="min-w-0 pb-0.5">
                      <div className="flex items-baseline gap-2 mb-1">
                        <span className="text-[10px] font-mono tabular-nums text-muted-foreground/40 shrink-0">
                          {String(i + 1).padStart(2, "0")}
                        </span>
                        <p className="text-sm font-semibold text-foreground">{step.label}</p>
                      </div>
                      <p className="text-[13px] text-muted-foreground leading-relaxed">{step.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* ── Right — upload form ── */}
        <div
          id="upload-form"
          className="lg:w-[48%] flex flex-col justify-center px-8 py-12 lg:px-12 bg-card/30"
        >
          <form
            onSubmit={handleSubmit}
            className="space-y-5 max-w-md w-full mx-auto animate-fade-in-up animation-delay-200"
          >

            <DropZone
              file={file}
              onFileSelect={setFile}
              onFileClear={() => { setFile(null); setUploadStep("idle"); }}
              disabled={isRunning}
            />

            <div className="space-y-1.5">
              <Label
                htmlFor="target"
                className="text-xs font-medium text-muted-foreground uppercase tracking-wide"
              >
                Target column <span className="text-destructive">*</span>
              </Label>
              <Input
                id="target"
                placeholder="e.g. survived, price, churn"
                value={targetColumn}
                onChange={(e) => setTargetColumn(e.target.value)}
                disabled={isRunning}
                className="h-10 bg-background border-border focus-visible:ring-1 focus-visible:ring-ring"
              />
              <p className="text-[11px] text-muted-foreground">
                The column you want to predict or analyse.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                Task type
              </Label>
              <div className="flex gap-1.5 flex-wrap">
                {PROBLEM_TYPES.map(({ value, label }) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setProblemType(value)}
                    disabled={isRunning}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-xs font-medium transition-all border cursor-pointer",
                      problemType === value
                        ? "bg-foreground text-background border-foreground"
                        : "border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground bg-transparent"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {showProgress && (
              <div className="rounded-lg border border-border bg-background p-4 shadow-sm">
                <ProgressStepper currentStep={uploadStep} message={liveMessage} />
              </div>
            )}

            {errorMessage && (
              <div className="flex items-start gap-2.5 rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                <AlertCircleIcon className="h-4 w-4 mt-0.5 shrink-0" />
                {errorMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={!canSubmit}
              className="w-full h-11 rounded-md bg-foreground text-sm font-semibold text-background hover:opacity-85 active:scale-[0.99] transition-all disabled:opacity-30 flex items-center justify-center gap-2 cursor-pointer"
            >
              {isRunning && <Loader2Icon className="h-4 w-4 animate-spin" />}
              {isRunning ? "Analysing…" : "Analyse dataset"}
            </button>
          </form>

          {/* Sample datasets */}
          {!isRunning && !file && (
            <div className="mt-8 max-w-md w-full mx-auto animate-fade-in animation-delay-300">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground mb-3">
                Or try a sample
              </p>
              <div className="flex flex-col gap-2">
                {SAMPLES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleSampleClick(s)}
                    disabled={!!loadingSample || isRunning}
                    className={cn(
                      "group flex items-center justify-between rounded-lg border border-border bg-background px-4 py-3 text-left transition-all hover:border-foreground/20 hover:shadow-sm active:scale-[0.99] disabled:opacity-40 cursor-pointer",
                      loadingSample === s.id && "opacity-60"
                    )}
                  >
                    <div>
                      <p className="text-sm font-medium text-foreground">{s.name}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">Target: <code className="font-mono">{s.target}</code></p>
                    </div>
                    {loadingSample === s.id ? (
                      <Loader2Icon className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                    ) : (
                      <span className={cn(
                        "text-[10px] font-semibold px-2 py-0.5 rounded-full border",
                        s.type === "regression"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-400 dark:border-emerald-800"
                          : "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/20 dark:text-blue-400 dark:border-blue-800"
                      )}>
                        {s.tag}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
