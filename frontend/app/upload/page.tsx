"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAppStore } from "@/lib/store";
import type { ProblemType } from "@/lib/types";
import { DropZone } from "@/components/upload/DropZone";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertCircleIcon, Loader2Icon } from "lucide-react";
import Link from "next/link";
import { ThemeToggle } from "@/components/ThemeToggle";
import { UserNav } from "@/components/UserNav";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/Logo";

const PROBLEM_TYPES: { value: ProblemType; label: string }[] = [
  { value: "classification", label: "Classification" },
  { value: "regression", label: "Regression" },
  { value: "clustering", label: "Clustering" },
  { value: "unknown", label: "Auto-detect" },
];

const SAMPLES = [
  { id: "spotify", name: "Spotify Tracks 2024",      tag: "Classification", filename: "spotify_tracks_2024.csv",    target: "hit",             type: "classification" as ProblemType, domain: "Music" },
  { id: "nba",     name: "NBA Player Stats 2023–24", tag: "Regression",     filename: "nba_stats_2024.csv",         target: "salary_millions", type: "regression"     as ProblemType, domain: "Sports" },
  { id: "mh",      name: "Mental Health in Tech",    tag: "Classification", filename: "mental_health_tech_2023.csv", target: "treatment",      type: "classification" as ProblemType, domain: "Healthcare" },
];

export default function UploadPage() {
  const router = useRouter();
  const setPendingUpload = useAppStore((s) => s.setPendingUpload);

  const [file, setFile] = useState<File | null>(null);
  const [targetColumn, setTargetColumn] = useState("");
  const [problemType, setProblemType] = useState<ProblemType>("unknown");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState<string | null>(null);

  function beginAnalysis(f: File, target: string, ptype: ProblemType, domain?: string) {
    setPendingUpload({ file: f, target_column: target, problem_type: ptype, domain });
    router.push("/pipeline");
  }

  async function handleSampleClick(sample: (typeof SAMPLES)[number]) {
    if (loadingSample) return;
    setLoadingSample(sample.id);
    try {
      const res = await fetch(`/samples/${sample.filename}`);
      const blob = await res.blob();
      const f = new File([blob], sample.filename, { type: "text/csv" });
      beginAnalysis(f, sample.target, sample.type, sample.domain);
    } catch {
      setErrorMessage("Could not load sample file.");
      setLoadingSample(null);
    }
  }

  const canSubmit = file !== null && targetColumn.trim() !== "" && !loadingSample;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit || !file) return;
    beginAnalysis(file, targetColumn, problemType);
  }

  return (
    <div className="min-h-dvh bg-background flex flex-col">
      <nav className="flex items-center justify-between px-6 sm:px-8 py-4 border-b border-border sticky top-0 z-30 bg-background/95 backdrop-blur-sm">
        <Link href="/">
          <Logo iconSize={20} />
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <UserNav />
        </div>
      </nav>

      <div className="flex-1 flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-md">
          <div className="mb-8 text-center">
            <h1 className="text-2xl font-bold tracking-tight text-foreground mb-2">
              Analyse a dataset
            </h1>
            <p className="text-sm text-muted-foreground">
              Upload a CSV, XLSX, or Parquet file and tell us what to predict or understand.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <DropZone
              file={file}
              onFileSelect={setFile}
              onFileClear={() => setFile(null)}
              disabled={!!loadingSample}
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
                disabled={!!loadingSample}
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
                    disabled={!!loadingSample}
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
              Analyse dataset
            </button>
          </form>

          {!file && (
            <div className="mt-8">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground mb-3">
                Or try a sample
              </p>
              <div className="flex flex-col gap-2">
                {SAMPLES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleSampleClick(s)}
                    disabled={!!loadingSample}
                    className={cn(
                      "group flex items-center justify-between rounded-lg border border-border bg-background px-4 py-3 text-left transition-all hover:border-foreground/20 hover:shadow-sm active:scale-[0.99] disabled:opacity-40 cursor-pointer",
                      loadingSample === s.id && "opacity-60"
                    )}
                  >
                    <div>
                      <p className="text-sm font-medium text-foreground">{s.name}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Target: <code className="font-mono">{s.target}</code>
                      </p>
                    </div>
                    {loadingSample === s.id ? (
                      <Loader2Icon className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                    ) : (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/20 dark:text-blue-400 dark:border-blue-800">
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
