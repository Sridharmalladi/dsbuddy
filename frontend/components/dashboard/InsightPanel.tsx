"use client";

import { useState } from "react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { RiskBadge } from "./RiskBadge";
import { Term } from "@/components/Term";
import type { AgenticInsights, Insight, ModelFitResult, Recommendation } from "@/lib/types";

// ── Count badge ────────────────────────────────────────────────────────────────

function CountBadge({ count }: { count: number }) {
  return (
    <Badge variant="secondary" className="text-[10px] ml-2 shrink-0">
      {count}
    </Badge>
  );
}

// ── Insights section (leakage_risk, outliers, multicollinearity, etc.) ─────────

function InsightsSection({ items }: { items: Insight[] }) {
  return (
    <div className="space-y-3">
      {items.map((item, i) => (
        <div key={i} className="space-y-1">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-0.5">
              <span className="text-xs font-medium capitalize">
                {item.type.replace(/_/g, " ")}
              </span>
              {(item.columns ?? []).length > 0 && (
                <div className="flex flex-wrap gap-1 mt-0.5">
                  {(item.columns ?? []).map((col) => (
                    <Badge
                      key={col}
                      variant="outline"
                      className="text-[10px] font-mono text-muted-foreground"
                    >
                      {col}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
            <RiskBadge severity={item.severity} />
          </div>
          <p className="text-xs text-muted-foreground">{item.message}</p>
          {i < items.length - 1 && <Separator className="mt-2" />}
        </div>
      ))}
    </div>
  );
}

// ── Recommendations section ────────────────────────────────────────────────────

function RecommendationsSection({ items }: { items: Recommendation[] }) {
  return (
    <div className="space-y-3">
      {items.map((rec, i) => (
        <div key={i} className="space-y-1">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium capitalize">
              {rec.category.replace(/_/g, " ")}
            </span>
            {(rec.columns ?? []).length > 0 && (
              <div className="flex flex-wrap gap-1 justify-end">
                {(rec.columns ?? []).map((col) => (
                  <Badge
                    key={col}
                    variant="outline"
                    className="text-[10px] font-mono text-muted-foreground"
                  >
                    {col}
                  </Badge>
                ))}
              </div>
            )}
          </div>
          <p className="text-xs font-medium text-foreground">{rec.action}</p>
          <p className="text-xs text-muted-foreground italic">{rec.rationale}</p>
          {i < items.length - 1 && <Separator className="mt-2" />}
        </div>
      ))}
    </div>
  );
}

// ── Model Scores section ───────────────────────────────────────────────────────

const PRIMARY_KEYS = ["accuracy", "r2", "auc"];

function ModelScoresSection({ scores }: { scores: ModelFitResult[] }) {
  const [selected, setSelected] = useState<string | null>(null);

  return (
    <div className="space-y-2">
      {scores.map((m) => {
        const isSelected = selected === m.model_name;
        const primaryKey = PRIMARY_KEYS.find((k) => k in m.metrics);
        const primaryVal = primaryKey != null ? m.metrics[primaryKey] : null;
        const hasError = !!m.error;

        return (
          <button
            key={m.model_name}
            onClick={() => setSelected(isSelected ? null : m.model_name)}
            className={`w-full rounded-md border p-3 text-left transition-colors ${
              isSelected
                ? "border-blue-500/40 bg-blue-500/5"
                : hasError
                ? "border-border bg-muted/20 opacity-60"
                : "border-border hover:bg-muted/30"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium">{m.model_name}</span>
              <div className="flex items-center gap-2">
                {hasError ? (
                  <span className="text-[10px] text-destructive/70">{m.error}</span>
                ) : primaryKey != null && primaryVal != null ? (
                  <span className="font-mono text-xs font-semibold text-green-600 dark:text-green-400">
                    <Term name={primaryKey === "r2" ? "R²" : primaryKey}>{primaryKey}</Term>{" "}
                    {(primaryVal * 100).toFixed(1)}%
                  </span>
                ) : null}
                <span className="text-[10px] text-muted-foreground">{m.fit_time_seconds}s</span>
              </div>
            </div>

            {!hasError && primaryVal != null && (
              <div className="mt-2 h-1 w-full rounded-full bg-muted">
                <div
                  className="h-1 rounded-full bg-green-500 transition-all duration-500"
                  style={{ width: `${Math.max(0, Math.min(100, primaryVal * 100))}%` }}
                />
              </div>
            )}

            {isSelected && !hasError && Object.keys(m.metrics).length > 0 && (
              <div className="mt-3 flex flex-wrap gap-3 border-t border-border pt-3">
                {Object.entries(m.metrics).map(([k, v]) => (
                  <div key={k} className="text-center">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      <Term name={k === "r2" ? "R²" : k}>{k}</Term>
                    </p>
                    <p className="font-mono text-xs font-semibold">{(v * 100).toFixed(2)}%</p>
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

// ── Main component ─────────────────────────────────────────────────────────────

interface InsightPanelProps {
  insights: AgenticInsights;
  modelScores?: ModelFitResult[];
}

export function InsightPanel({ insights, modelScores = [] }: InsightPanelProps) {
  const allInsights = insights.insights ?? [];
  const allRecs = insights.recommendations ?? [];
  const allModels = insights.suggested_models ?? [];
  const leakageCols = insights.leakage_risk_columns ?? [];

  const highInsights = allInsights.filter((i) => i.severity === "high");
  const otherInsights = allInsights.filter((i) => i.severity !== "high");

  const defaultOpen: string[] = [];
  if (leakageCols.length > 0) defaultOpen.push("leakage");
  if (highInsights.length > 0) defaultOpen.push("findings-high");
  if (allRecs.length > 0) defaultOpen.push("recommendations");
  if (modelScores.length > 0) defaultOpen.push("model-scores");

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">AI Insights</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Summary */}
        <div className="rounded-md bg-muted/50 px-4 py-3">
          <p className="text-xs leading-relaxed text-foreground">
            {insights.summary}
          </p>
        </div>

        <Accordion type="multiple" defaultValue={defaultOpen} className="space-y-1">
          {/* Leakage risk */}
          {leakageCols.length > 0 && (
            <AccordionItem value="leakage" className="border rounded-md px-3">
              <AccordionTrigger className="text-xs font-medium py-3 hover:no-underline">
                <span className="flex items-center">
                  Leakage risk columns
                  <CountBadge count={leakageCols.length} />
                </span>
              </AccordionTrigger>
              <AccordionContent className="pb-3">
                <div className="flex flex-wrap gap-1.5">
                  {leakageCols.map((col) => (
                    <Badge
                      key={col}
                      variant="outline"
                      className="font-mono text-[11px] bg-red-50 border-red-300 text-red-800 dark:bg-red-900/20 dark:text-red-400"
                    >
                      {col}
                    </Badge>
                  ))}
                </div>
              </AccordionContent>
            </AccordionItem>
          )}

          {/* High-severity findings */}
          {highInsights.length > 0 && (
            <AccordionItem value="findings-high" className="border rounded-md px-3">
              <AccordionTrigger className="text-xs font-medium py-3 hover:no-underline">
                <span className="flex items-center">
                  Critical findings
                  <CountBadge count={highInsights.length} />
                </span>
              </AccordionTrigger>
              <AccordionContent className="pb-3">
                <InsightsSection items={highInsights} />
              </AccordionContent>
            </AccordionItem>
          )}

          {/* Other findings */}
          {otherInsights.length > 0 && (
            <AccordionItem value="findings-other" className="border rounded-md px-3">
              <AccordionTrigger className="text-xs font-medium py-3 hover:no-underline">
                <span className="flex items-center">
                  Other findings
                  <CountBadge count={otherInsights.length} />
                </span>
              </AccordionTrigger>
              <AccordionContent className="pb-3">
                <InsightsSection items={otherInsights} />
              </AccordionContent>
            </AccordionItem>
          )}

          {/* Recommendations */}
          {allRecs.length > 0 && (
            <AccordionItem value="recommendations" className="border rounded-md px-3">
              <AccordionTrigger className="text-xs font-medium py-3 hover:no-underline">
                <span className="flex items-center">
                  Recommendations
                  <CountBadge count={allRecs.length} />
                </span>
              </AccordionTrigger>
              <AccordionContent className="pb-3">
                <RecommendationsSection items={allRecs} />
              </AccordionContent>
            </AccordionItem>
          )}

          {/* Real model scores */}
          {modelScores.length > 0 && (
            <AccordionItem value="model-scores" className="border rounded-md px-3">
              <AccordionTrigger className="text-xs font-medium py-3 hover:no-underline">
                <span className="flex items-center">
                  Model scores
                  <CountBadge count={modelScores.length} />
                </span>
              </AccordionTrigger>
              <AccordionContent className="pb-3">
                <p className="mb-2 text-[10px] text-muted-foreground">
                  3-fold <Term name="cross-validation">cross-validated</Term> scores on your data. Click a row for full metrics.
                </p>
                <ModelScoresSection scores={modelScores} />
              </AccordionContent>
            </AccordionItem>
          )}

          {/* Suggested models (shown only if no real scores) */}
          {modelScores.length === 0 && allModels.length > 0 && (
            <AccordionItem value="models" className="border rounded-md px-3">
              <AccordionTrigger className="text-xs font-medium py-3 hover:no-underline">
                <span className="flex items-center">
                  Suggested models
                  <CountBadge count={allModels.length} />
                </span>
              </AccordionTrigger>
              <AccordionContent className="pb-3">
                <div className="flex flex-wrap gap-1.5">
                  {allModels.map((model) => (
                    <Badge key={model} variant="secondary" className="text-xs">
                      {model}
                    </Badge>
                  ))}
                </div>
              </AccordionContent>
            </AccordionItem>
          )}
        </Accordion>

        {allInsights.length === 0 &&
          allRecs.length === 0 &&
          leakageCols.length === 0 && (
            <p className="text-xs text-muted-foreground text-center py-4">
              No additional insights available.
            </p>
          )}
      </CardContent>
    </Card>
  );
}

// ── Skeleton ───────────────────────────────────────────────────────────────────

export function InsightPanelSkeleton() {
  return (
    <Card>
      <CardHeader className="pb-3">
        <Skeleton className="h-4 w-24" />
      </CardHeader>
      <CardContent className="space-y-4">
        <Skeleton className="h-16 w-full rounded-md" />
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-full rounded-md" />
        ))}
      </CardContent>
    </Card>
  );
}
