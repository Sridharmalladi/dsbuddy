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
import type { AgenticInsights, Insight, Recommendation } from "@/lib/types";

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

// ── Main component ─────────────────────────────────────────────────────────────

interface InsightPanelProps {
  insights: AgenticInsights;
}

export function InsightPanel({ insights }: InsightPanelProps) {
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

          {/* Suggested models */}
          {allModels.length > 0 && (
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
