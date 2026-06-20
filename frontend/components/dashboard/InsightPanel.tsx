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
import type {
  InsightSection,
  DataQualityIssue,
  FeatureEngineeringIdea,
  LeakageWarning,
  ModelingRecommendation,
  RiskItem,
} from "@/lib/types";

// ── Confidence badge ───────────────────────────────────────────────────────────

function ConfidenceBadge({ confidence }: { confidence: number }) {
  const pct = Math.round(confidence * 100);
  const className =
    pct >= 80
      ? "border-green-200 bg-green-50 text-green-800 dark:bg-green-900/20 dark:text-green-400"
      : pct >= 50
      ? "border-blue-200 bg-blue-50 text-blue-800 dark:bg-blue-900/20 dark:text-blue-400"
      : "border-muted bg-muted text-muted-foreground";

  return (
    <Badge variant="outline" className={`text-[10px] shrink-0 ${className}`}>
      {pct}% confidence
    </Badge>
  );
}

// ── Section count badge ────────────────────────────────────────────────────────

function CountBadge({ count }: { count: number }) {
  return (
    <Badge variant="secondary" className="text-[10px] ml-2 shrink-0">
      {count}
    </Badge>
  );
}

// ── Section renderers ──────────────────────────────────────────────────────────

function DataQualitySection({ items }: { items: DataQualityIssue[] }) {
  return (
    <div className="space-y-3">
      {items.map((issue, i) => (
        <div key={i} className="space-y-1">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium">{issue.column}</span>
            <RiskBadge severity={issue.severity} />
          </div>
          <p className="text-xs text-muted-foreground">{issue.description}</p>
          {issue.recommendation && (
            <p className="text-xs text-primary/80 italic">
              → {issue.recommendation}
            </p>
          )}
          {i < items.length - 1 && <Separator className="mt-2" />}
        </div>
      ))}
    </div>
  );
}

function FeatureEngineeringSection({ items }: { items: FeatureEngineeringIdea[] }) {
  return (
    <div className="space-y-3">
      {items.map((idea, i) => (
        <div key={i} className="space-y-1">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium">{idea.name}</span>
            <ConfidenceBadge confidence={idea.confidence} />
          </div>
          <p className="text-xs text-muted-foreground">{idea.description}</p>
          {idea.columns_involved.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1">
              {idea.columns_involved.map((col) => (
                <Badge
                  key={col}
                  variant="outline"
                  className="text-[10px] text-muted-foreground"
                >
                  {col}
                </Badge>
              ))}
            </div>
          )}
          {i < items.length - 1 && <Separator className="mt-2" />}
        </div>
      ))}
    </div>
  );
}

function LeakageSection({ items }: { items: LeakageWarning[] }) {
  return (
    <div className="space-y-3">
      {items.map((w, i) => (
        <div key={i} className="space-y-1">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium font-mono">{w.column}</span>
            <RiskBadge severity={w.severity} />
          </div>
          <p className="text-xs text-muted-foreground">{w.reason}</p>
          {i < items.length - 1 && <Separator className="mt-2" />}
        </div>
      ))}
    </div>
  );
}

function ModelingSection({ items }: { items: ModelingRecommendation[] }) {
  return (
    <div className="space-y-3">
      {items.map((rec, i) => (
        <div key={i} className="space-y-1.5">
          <span className="text-xs font-semibold">{rec.model_type}</span>
          <p className="text-xs text-muted-foreground">{rec.rationale}</p>
          {rec.preprocessing_steps.length > 0 && (
            <ul className="list-disc list-inside space-y-0.5">
              {rec.preprocessing_steps.map((step, j) => (
                <li key={j} className="text-xs text-muted-foreground">
                  {step}
                </li>
              ))}
            </ul>
          )}
          {i < items.length - 1 && <Separator className="mt-2" />}
        </div>
      ))}
    </div>
  );
}

function StringListSection({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1.5">
      {items.map((note, i) => (
        <li key={i} className="text-xs text-muted-foreground flex gap-2">
          <span className="text-primary shrink-0 mt-0.5">•</span>
          <span>{note}</span>
        </li>
      ))}
    </ul>
  );
}

function RiskItemsSection({ items }: { items: RiskItem[] }) {
  return (
    <div className="space-y-3">
      {items.map((risk, i) => (
        <div key={i} className="space-y-1">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-0.5">
              <span className="text-xs font-medium">{risk.risk_type}</span>
              {risk.column && (
                <span className="block text-[10px] text-muted-foreground font-mono">
                  {risk.column}
                </span>
              )}
            </div>
            <RiskBadge severity={risk.severity} />
          </div>
          <p className="text-xs text-muted-foreground">{risk.description}</p>
          {i < items.length - 1 && <Separator className="mt-2" />}
        </div>
      ))}
    </div>
  );
}

// ── Section definitions ────────────────────────────────────────────────────────

interface SectionDef {
  id: string;
  title: string;
  count: (ins: InsightSection) => number;
  render: (ins: InsightSection) => React.ReactNode;
}

const SECTIONS: SectionDef[] = [
  {
    id: "leakage",
    title: "Leakage warnings",
    count: (ins) => ins.leakage_warnings.length,
    render: (ins) => <LeakageSection items={ins.leakage_warnings} />,
  },
  {
    id: "quality",
    title: "Data quality issues",
    count: (ins) => ins.data_quality_issues.length,
    render: (ins) => <DataQualitySection items={ins.data_quality_issues} />,
  },
  {
    id: "risk",
    title: "Risk items",
    count: (ins) => ins.risk_items.length,
    render: (ins) => <RiskItemsSection items={ins.risk_items} />,
  },
  {
    id: "features",
    title: "Feature engineering ideas",
    count: (ins) => ins.feature_engineering_ideas.length,
    render: (ins) => (
      <FeatureEngineeringSection items={ins.feature_engineering_ideas} />
    ),
  },
  {
    id: "modeling",
    title: "Modeling recommendations",
    count: (ins) => ins.modeling_recommendations.length,
    render: (ins) => <ModelingSection items={ins.modeling_recommendations} />,
  },
  {
    id: "missing",
    title: "Missing data strategy",
    count: (ins) => ins.missing_data_strategy.length,
    render: (ins) => <StringListSection items={ins.missing_data_strategy} />,
  },
  {
    id: "imbalance",
    title: "Class imbalance notes",
    count: (ins) => ins.class_imbalance_notes.length,
    render: (ins) => <StringListSection items={ins.class_imbalance_notes} />,
  },
  {
    id: "outliers",
    title: "Outlier notes",
    count: (ins) => ins.outlier_notes.length,
    render: (ins) => <StringListSection items={ins.outlier_notes} />,
  },
];

// ── Main component ─────────────────────────────────────────────────────────────

interface InsightPanelProps {
  insights: InsightSection;
}

export function InsightPanel({ insights }: InsightPanelProps) {
  const visibleSections = SECTIONS.filter((s) => s.count(insights) > 0);

  // Open leakage and quality by default since they're highest priority
  const defaultOpen = ["leakage", "quality", "risk"].filter((id) =>
    visibleSections.some((s) => s.id === id)
  );

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">AI Insights</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Summary — always visible */}
        <div className="rounded-md bg-muted/50 px-4 py-3">
          <p className="text-xs leading-relaxed text-foreground">
            {insights.summary}
          </p>
        </div>

        {/* Accordion sections */}
        {visibleSections.length > 0 ? (
          <Accordion
            type="multiple"
            defaultValue={defaultOpen}
            className="space-y-1"
          >
            {visibleSections.map((section) => (
              <AccordionItem
                key={section.id}
                value={section.id}
                className="border rounded-md px-3"
              >
                <AccordionTrigger className="text-xs font-medium py-3 hover:no-underline">
                  <span className="flex items-center">
                    {section.title}
                    <CountBadge count={section.count(insights)} />
                  </span>
                </AccordionTrigger>
                <AccordionContent className="pb-3">
                  {section.render(insights)}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        ) : (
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
