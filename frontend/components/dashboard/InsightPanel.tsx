"use client";

import { useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Term } from "@/components/Term";
import type { AgenticInsights, Insight, LeakageEvidence, ModelFitResult, Recommendation } from "@/lib/types";
import { cn } from "@/lib/utils";

const LEAKAGE_REASON_LABEL: Record<LeakageEvidence["reason"], string> = {
  near_perfect_correlation: "correlation",
  near_perfect_single_feature_score: "single-feature score",
  identifier_like_cardinality: "id-like column",
};

const BEATS_BASELINE_THRESHOLD = 3; // percentage points

const SEVERITY_DOT: Record<string, string> = {
  high: "bg-red-500",
  medium: "bg-amber-500",
  low: "bg-green-500",
};

function SeverityDot({ severity }: { severity: string }) {
  return (
    <span className={cn("inline-block h-1.5 w-1.5 rounded-full shrink-0 mt-1.5", SEVERITY_DOT[severity] ?? "bg-muted-foreground")} />
  );
}

// ── Model scores panel ────────────────────────────────────────────────────────

const PRIMARY_KEYS = ["accuracy", "r2", "auc"];

function ModelScoresPanel({ scores }: { scores: ModelFitResult[] }) {
  const [selected, setSelected] = useState<string | null>(null);

  const primaryValOf = (m: ModelFitResult) => {
    const key = PRIMARY_KEYS.find((k) => k in m.metrics);
    return key != null ? m.metrics[key] : null;
  };

  const baseline = scores.find((m) => m.is_baseline && !m.error && primaryValOf(m) != null);
  const baselineVal = baseline ? primaryValOf(baseline) : null;

  const best = scores
    .filter((m) => !m.is_baseline && !m.error && primaryValOf(m) != null)
    .reduce<{ name: string; val: number } | null>((best, m) => {
      const val = primaryValOf(m)!;
      return !best || val > best.val ? { name: m.model_name, val } : best;
    }, null);
  const bestName = best?.name;
  const delta = best != null && baselineVal != null ? (best.val - baselineVal) * 100 : null;

  return (
    <div className="space-y-2">
      {delta != null && (
        <div
          className={cn(
            "rounded border px-3 py-2 text-[11px] leading-relaxed mb-1",
            delta < BEATS_BASELINE_THRESHOLD
              ? "border-amber-300/50 bg-amber-500/8 text-amber-700 dark:text-amber-400"
              : "border-green-300/40 bg-green-500/8 text-green-700 dark:text-green-400"
          )}
        >
          {delta < BEATS_BASELINE_THRESHOLD
            ? `Best model (${best!.name}) only beats the baseline by ${delta.toFixed(1)} pts — may not be finding real signal.`
            : `Best model (${best!.name}) beats the baseline by +${delta.toFixed(1)} pts.`}
        </div>
      )}
      {scores.map((m) => {
        const isSelected = selected === m.model_name;
        const primaryKey = PRIMARY_KEYS.find((k) => k in m.metrics);
        const primaryVal = primaryKey != null ? m.metrics[primaryKey] : null;
        const isBest = m.model_name === bestName;

        return (
          <button
            key={m.model_name}
            onClick={() => setSelected(isSelected ? null : m.model_name)}
            className={cn(
              "w-full text-left rounded border px-3 py-2.5 transition-all",
              m.is_baseline && "border-dashed",
              isSelected ? "border-foreground/30 bg-secondary" : "border-border/50 hover:border-foreground/20 hover:bg-secondary/60",
              m.error && "opacity-50"
            )}
          >
            <div className="flex items-center justify-between gap-3">
              <span className={cn("text-xs text-foreground flex items-center gap-1.5", isBest ? "font-bold" : "font-medium")}>
                {m.model_name}
                {m.is_baseline && (
                  <span className="text-[9px] font-normal uppercase tracking-wide text-muted-foreground/60 dark:text-muted-foreground/90 border border-border/60 rounded px-1 py-px">
                    baseline
                  </span>
                )}
              </span>
              <div className="flex items-center gap-3 shrink-0">
                {m.error ? (
                  <span className="text-[10px] text-destructive/70">failed</span>
                ) : primaryVal != null ? (
                  <span className="flex items-center gap-1.5">
                    {primaryKey && (
                      <span className="text-[9px] uppercase tracking-wide text-muted-foreground/60 dark:text-muted-foreground/90">{primaryKey}</span>
                    )}
                    <span
                      className={cn(
                        "font-mono text-xs font-semibold",
                        isBest ? "text-green-600 dark:text-green-400" : "text-foreground"
                      )}
                    >
                      {(primaryVal * 100).toFixed(1)}%
                    </span>
                  </span>
                ) : null}
                <span className="text-[10px] text-muted-foreground">{m.fit_time_seconds}s</span>
              </div>
            </div>

            {!m.error && primaryVal != null && (
              <div className="mt-2 h-1 w-full rounded-full bg-border overflow-hidden">
                <div
                  className={cn("h-full rounded-full transition-all duration-700", isBest ? "bg-green-500" : "bg-muted-soft")}
                  style={{ width: `${Math.max(0, Math.min(100, primaryVal * 100))}%` }}
                />
              </div>
            )}

            {isSelected && !m.error && Object.keys(m.metrics).length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-4 border-t border-border/40 pt-2.5">
                {Object.entries(m.metrics).map(([k, v]) => (
                  <div key={k} className="text-left">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      <Term name={k}>{k}</Term>
                    </p>
                    <p className="font-mono text-xs font-semibold text-foreground">{(v * 100).toFixed(2)}%</p>
                  </div>
                ))}
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ── Main ─────────────────────────────────────────────────────────────────────

interface InsightPanelProps {
  insights: AgenticInsights | null;
  modelScores?: ModelFitResult[];
  leakageEvidence?: LeakageEvidence[];
}

export function InsightPanel({ insights, modelScores = [], leakageEvidence = [] }: InsightPanelProps) {
  const allInsights = insights?.insights ?? [];
  const allRecs = insights?.recommendations ?? [];
  const highInsights = allInsights.filter((i) => i.severity === "high");
  const otherInsights = allInsights.filter((i) => i.severity !== "high");

  if (!insights && modelScores.length === 0 && leakageEvidence.length === 0) {
    return (
      <div className="rounded border border-dashed border-border/60 p-10 text-center text-xs text-muted-foreground">
        No AI insights — check the backend logs.
      </div>
    );
  }

  return (
    <div className="space-y-8">

      {/* Recommendation chips */}
      {allRecs.length > 0 && (
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-3">
            Recommended actions
          </p>
          <div className="flex flex-wrap gap-2">
            {allRecs.slice(0, 6).map((rec, i) => (
              <RecommendationChip key={i} rec={rec} />
            ))}
          </div>
          {allRecs.length > 6 && (
            <div className="mt-3 space-y-1.5 pl-0.5">
              {allRecs.slice(6).map((rec, i) => (
                <p key={i} className="text-xs text-muted-foreground flex items-start gap-2">
                  <span className="text-foreground/30 shrink-0 mt-0.5">→</span>
                  {rec.action}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Findings */}
      {(highInsights.length > 0 || otherInsights.length > 0) && (
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-3">
            Findings
          </p>
          <div className="space-y-3">
            {[...highInsights, ...otherInsights].map((item, i) => (
              <FindingRow key={i} item={item} />
            ))}
          </div>
        </div>
      )}

      {/* Leakage risk — computed by a deterministic detector, not LLM-guessed */}
      {leakageEvidence.length > 0 && (
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-1">
            <Term name="leakage">Leakage risk</Term>
          </p>
          <p className="text-[11px] text-muted-foreground/60 dark:text-muted-foreground/90 mb-3">
            Computed statistically, not AI-guessed — each one below is a threshold check, not an opinion.
          </p>
          <div className="space-y-2">
            {leakageEvidence.map((ev) => (
              <div key={ev.column} className="rounded border border-red-300/40 bg-red-500/8 px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-red-600 dark:text-red-400">{ev.column}</span>
                  <span className="text-[10px] font-mono text-red-600/70 dark:text-red-400/70 shrink-0">
                    {LEAKAGE_REASON_LABEL[ev.reason]} · {ev.evidence}
                  </span>
                </div>
                <p className="text-[11px] text-foreground/70 dark:text-foreground/95 mt-1 leading-relaxed">{ev.detail}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Model scores */}
      {modelScores.length > 0 && (
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-1">
            Models
          </p>
          <p className="text-[11px] text-muted-foreground/60 dark:text-muted-foreground/90 mb-3">
            <Term name="held-out test set">Held-out 20% test set</Term> — fit on the other 80%, scored on rows never seen during training · click a row for all metrics
          </p>
          <ModelScoresPanel scores={modelScores} />
        </div>
      )}
    </div>
  );
}

function RecommendationChip({ rec }: { rec: Recommendation }) {
  const [open, setOpen] = useState(false);
  return (
    <button
      onClick={() => setOpen((v) => !v)}
      className={cn(
        "rounded border px-3 py-1.5 text-xs font-medium transition-all text-left",
        open
          ? "border-foreground/30 bg-secondary text-foreground"
          : "border-border text-muted-foreground hover:border-foreground/25 hover:text-foreground"
      )}
    >
      {open ? (
        <span className="block text-xs leading-relaxed">
          {rec.action}
          {rec.columns.length > 0 && (
            <span className="ml-1.5 font-mono text-[10px] opacity-60">
              ({rec.columns.slice(0, 3).join(", ")})
            </span>
          )}
        </span>
      ) : (
        <span>
          {rec.category.replace(/_/g, " ")}
          {rec.columns.length > 0 && (
            <span className="ml-1.5 font-mono text-[10px] opacity-50">
              {rec.columns[0]}{rec.columns.length > 1 ? ` +${rec.columns.length - 1}` : ""}
            </span>
          )}
        </span>
      )}
    </button>
  );
}

function FindingRow({ item }: { item: Insight }) {
  return (
    <div className="flex items-start gap-2.5">
      <SeverityDot severity={item.severity} />
      <div className="flex-1 min-w-0">
        <p className="text-xs text-foreground/80 dark:text-foreground/95 leading-relaxed">{item.message}</p>
        {item.columns.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {item.columns.slice(0, 5).map((col) => (
              <span key={col} className="font-mono text-[10px] text-muted-foreground bg-muted/60 rounded px-1.5 py-0.5">
                {col}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function InsightPanelSkeleton() {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
        <Skeleton className="h-4 w-4/6" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-3 w-24" />
        <div className="flex gap-2 flex-wrap">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-8 w-32 rounded" />)}
        </div>
      </div>
    </div>
  );
}
