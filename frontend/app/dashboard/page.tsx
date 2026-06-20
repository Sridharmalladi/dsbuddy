"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useAppStore } from "@/lib/store";
import {
  DatasetSummaryCard,
  DatasetSummaryCardSkeleton,
} from "@/components/dashboard/DatasetSummaryCard";
import {
  InsightPanel,
  InsightPanelSkeleton,
} from "@/components/dashboard/InsightPanel";
import { MulticollinearityPanel } from "@/components/dashboard/MulticollinearityPanel";
import { DataPreviewTable } from "@/components/dashboard/DataPreviewTable";
import { NotebookExportButton } from "@/components/dashboard/NotebookExportButton";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeftIcon } from "lucide-react";
import { useAssist } from "@/lib/assist-context";
import type { AnalyzeResponse } from "@/lib/types";

// Browser-only components — dynamically imported with ssr:false to avoid
// hydration crashes from ResizeObserver (@xyflow/react, recharts) and
// fixed-position tooltips (RiskHeatmap, ChatDrawer).
const FeatureGraphView = dynamic(
  () => import("@/components/dashboard/FeatureGraphView").then((m) => ({ default: m.FeatureGraphView })),
  { ssr: false, loading: () => <Skeleton className="h-[500px] w-full rounded-lg" /> }
);
const DistributionChart = dynamic(
  () => import("@/components/dashboard/DistributionChart").then((m) => ({ default: m.DistributionChart })),
  { ssr: false }
);
const CorrelationPanel = dynamic(
  () => import("@/components/dashboard/CorrelationPanel").then((m) => ({ default: m.CorrelationPanel })),
  { ssr: false }
);
const RiskHeatmap = dynamic(
  () => import("@/components/dashboard/RiskHeatmap").then((m) => ({ default: m.RiskHeatmap })),
  { ssr: false }
);
const ChatDrawer = dynamic(
  () => import("@/components/dashboard/ChatDrawer").then((m) => ({ default: m.ChatDrawer })),
  { ssr: false }
);

export default function DashboardPage() {
  const result = useAppStore((s) => s.result);
  const router = useRouter();
  const { on: assistOn, toggle: toggleAssist } = useAssist();

  // Wait one tick for hydration before redirecting — Zustand resets on hard refresh.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  useEffect(() => {
    if (hydrated && !result) router.replace("/upload");
  }, [hydrated, result, router]);

  if (!hydrated || !result) return <DashboardSkeleton />;

  return (
    <div className="min-h-screen bg-background transition-colors duration-200">
      {/* ── Top bar ── */}
      <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur-sm px-4 py-2.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 min-w-0">
          <Button variant="ghost" size="sm" asChild className="shrink-0">
            <Link href="/upload">
              <ArrowLeftIcon className="h-4 w-4 mr-1" />
              <span className="hidden sm:inline">New analysis</span>
            </Link>
          </Button>
          <Separator orientation="vertical" className="h-4 shrink-0" />
          <h1
            className="text-sm font-semibold truncate"
            title={result.file_info.filename}
          >
            {result.file_info.filename}
          </h1>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={toggleAssist}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors border ${
              assistOn
                ? "bg-blue-500/10 border-blue-500/30 text-blue-600 dark:text-blue-400"
                : "border-border text-muted-foreground hover:text-foreground hover:bg-muted/50"
            }`}
          >
            ✦ Assist
          </button>
          <NotebookExportButton result={result} />
          <ThemeToggle />
        </div>
      </header>

      {/* ── 3-column body ── */}
      <div className="grid grid-cols-1 md:grid-cols-[260px_1fr_260px] gap-4 p-4 items-start max-w-screen-2xl mx-auto">

        {/* Left: dataset summary */}
        <aside className="space-y-4">
          <ErrorBoundary label="Dataset summary">
            <DatasetSummaryCard result={result} />
          </ErrorBoundary>
        </aside>

        {/* Center: insights + graph + charts */}
        <main className="space-y-6 min-w-0">
          {/* Data preview table — collapsed by default */}
          <ErrorBoundary label="Data preview">
            {result.preview_rows.length > 0 && result.profile && (
              <DataPreviewTable
                rows={result.preview_rows}
                columns={result.profile.columns}
                semanticLabels={result.semantic_labels}
              />
            )}
          </ErrorBoundary>

          <ErrorBoundary label="AI insights">
            {result.insights ? (
              <InsightPanel
                insights={result.insights}
                modelScores={result.model_scores}
              />
            ) : (
              <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                No AI insights available — ensure the backend agentic reasoning
                step completed successfully.
              </div>
            )}
          </ErrorBoundary>

          {/* Multicollinearity clusters */}
          <ErrorBoundary label="Multicollinearity">
            {result.graph && <MulticollinearityPanel graph={result.graph} />}
          </ErrorBoundary>

          {/* Feature graph — hidden on mobile */}
          <div className="hidden md:block">
            <ErrorBoundary label="Feature graph">
              <FeatureGraphView result={result} />
            </ErrorBoundary>
          </div>

          <ErrorBoundary label="Correlation chart">
            {result.profile && <CorrelationPanel result={result} />}
          </ErrorBoundary>

          <ErrorBoundary label="Distribution charts">
            {result.profile && <DistributionChart result={result} />}
          </ErrorBoundary>

          <ErrorBoundary label="Risk heatmap">
            {result.insights && <RiskHeatmap insights={result.insights} />}
          </ErrorBoundary>
        </main>

        {/* Right: supplementary info */}
        <aside className="space-y-4">
          <ErrorBoundary label="Profile summary">
            <ProfileSummaryAside result={result} />
          </ErrorBoundary>
        </aside>
      </div>

      {/* Floating chat drawer */}
      <ChatDrawer result={result} />
    </div>
  );
}

// ── Right-column supplementary aside ──────────────────────────────────────────

function ProfileSummaryAside({ result }: { result: AnalyzeResponse }) {
  const profile = result.profile;
  if (!profile) return null;

  const highMissing = profile.columns
    .filter((c) => c.missing_pct > 5)
    .sort((a, b) => b.missing_pct - a.missing_pct)
    .slice(0, 8);

  const highSkew = profile.columns
    .filter((c) => c.skew !== null && Math.abs(c.skew) > 1)
    .sort((a, b) => Math.abs(b.skew ?? 0) - Math.abs(a.skew ?? 0))
    .slice(0, 6);

  return (
    <div className="space-y-4">
      {/* Missingness spotlight */}
      {highMissing.length > 0 && (
        <div className="rounded-lg border border-border bg-card p-3 space-y-2 transition-shadow hover:shadow-sm">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            High missingness
          </p>
          {highMissing.map((c) => (
            <div key={c.name} className="flex items-center justify-between gap-2">
              <span className="text-xs truncate max-w-[120px]" title={c.name}>
                {c.name}
              </span>
              <span
                className={`text-xs font-mono font-medium ${
                  c.missing_pct > 30
                    ? "text-destructive"
                    : c.missing_pct > 10
                    ? "text-yellow-600 dark:text-yellow-400"
                    : "text-muted-foreground"
                }`}
              >
                {c.missing_pct.toFixed(1)}%
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Skewness spotlight */}
      {highSkew.length > 0 && (
        <div className="rounded-lg border border-border bg-card p-3 space-y-2 transition-shadow hover:shadow-sm">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            High skewness
          </p>
          {highSkew.map((c) => (
            <div key={c.name} className="flex items-center justify-between gap-2">
              <span className="text-xs truncate max-w-[120px]" title={c.name}>
                {c.name}
              </span>
              <span className="text-xs font-mono font-medium text-muted-foreground">
                {(c.skew ?? 0) > 0 ? "+" : ""}
                {(c.skew ?? 0).toFixed(2)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Loading skeleton ──────────────────────────────────────────────────────────

function DashboardSkeleton() {
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 border-b bg-card px-4 py-2.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Skeleton className="h-7 w-28" />
          <div className="h-4 w-px bg-border" />
          <Skeleton className="h-4 w-40" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-36 rounded-md" />
          <Skeleton className="h-8 w-8 rounded-md" />
        </div>
      </header>
      <div className="grid grid-cols-1 md:grid-cols-[260px_1fr_260px] gap-4 p-4 items-start max-w-screen-2xl mx-auto">
        <aside>
          <DatasetSummaryCardSkeleton />
        </aside>
        <main className="space-y-6">
          <InsightPanelSkeleton />
          <Skeleton className="hidden md:block h-[500px] w-full rounded-lg" />
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-36 w-full rounded-lg" />
            ))}
          </div>
          <Skeleton className="h-48 w-full rounded-lg" />
        </main>
        <aside className="space-y-4">
          <Skeleton className="h-40 w-full rounded-lg" />
          <Skeleton className="h-32 w-full rounded-lg" />
        </aside>
      </div>
    </div>
  );
}
