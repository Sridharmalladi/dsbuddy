"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { useQuery } from "@tanstack/react-query";
import { listAnalyses, getAnalysis } from "@/lib/api";
import { useAppStore } from "@/lib/store";
import type { FullAnalysis, HistoryAnalysis } from "@/lib/types";
import { ThemeToggle } from "@/components/ThemeToggle";
import { UserNav } from "@/components/UserNav";
import { QualityBadge, type QualityTier } from "@/components/dashboard/QualityBadge";
import { Skeleton } from "@/components/ui/skeleton";
import { CalendarIcon, DatabaseIcon, ArrowRightIcon, UploadIcon } from "lucide-react";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function _mapScore(score: string): QualityTier {
  if (score === "good") return "good";
  if (score === "moderate") return "fair";
  if (score === "poor") return "poor";
  return "unknown";
}

function AnalysisCard({
  item,
  onOpen,
  loading,
}: {
  item: HistoryAnalysis;
  onOpen: (id: string) => void;
  loading: boolean;
}) {
  return (
    <div className="group rounded-xl border border-border bg-background p-5 flex flex-col gap-4 hover:border-foreground/15 hover:shadow-md transition-all duration-200">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-sm text-foreground truncate leading-snug" title={item.filename}>
            {item.filename}
          </p>
          {item.summary && (
            <p className="text-xs text-muted-foreground mt-1.5 line-clamp-2 leading-relaxed">
              {item.summary}
            </p>
          )}
        </div>
        <QualityBadge tier={_mapScore(item.quality_score)} className="shrink-0" />
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <DatabaseIcon className="h-3 w-3" />
          {item.row_count.toLocaleString()} rows · {item.column_count} cols
        </span>
        <span className="flex items-center gap-1.5">
          <CalendarIcon className="h-3 w-3" />
          {formatDate(item.created_at)}
        </span>
      </div>

      <button
        disabled={loading}
        onClick={() => onOpen(item.id)}
        className="mt-auto w-full flex items-center justify-center gap-2 rounded-md border border-border py-2 text-xs font-medium text-muted-foreground hover:border-foreground/20 hover:text-foreground hover:bg-secondary/50 active:scale-[0.99] transition-all disabled:opacity-40 cursor-pointer"
      >
        {loading ? (
          <>
            <span className="h-3 w-3 rounded-full border-2 border-muted-foreground/30 border-t-muted-foreground animate-spin" />
            Loading…
          </>
        ) : (
          <>
            Open analysis
            <ArrowRightIcon className="h-3 w-3 opacity-50 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
          </>
        )}
      </button>
    </div>
  );
}

function HistorySkeletons() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="rounded-xl border border-border p-5 space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-2/3" />
            </div>
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
          <Skeleton className="h-3 w-1/2" />
          <Skeleton className="h-8 w-full rounded-md" />
        </div>
      ))}
    </div>
  );
}

export default function HistoryPage() {
  const router = useRouter();
  const { setResult, resetChat, loadHistory } = useAppStore();
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const { data: analyses, isLoading, error } = useQuery({
    queryKey: ["analyses"],
    queryFn: listAnalyses,
  });

  async function handleOpen(id: string) {
    if (loadingId) return;
    setLoadingId(id);
    try {
      const full: FullAnalysis = await getAnalysis(id);

      const analyzeResult = {
        file_info: {
          filename: full.filename,
          size_bytes: 0,
          row_count: full.row_count,
          column_count: full.column_count,
          columns: [],
        },
        profile: null,
        graph: full.graph,
        semantic_labels: null,
        insights: full.full_insights,
        model_scores: [],
        preview_rows: [],
        analysis_id: full.id,
      };

      resetChat();
      setResult(analyzeResult, `history_${id}`);

      if (full.chat_history?.length) {
        const userCount = full.chat_history.filter((m) => m.role === "user").length;
        loadHistory(
          full.chat_history.map((m) => ({
            role: m.role as "user" | "assistant",
            content: m.content,
          })),
          Math.max(0, 10 - userCount)
        );
      }

      router.push("/dashboard");
    } catch {
      setLoadingId(null);
    }
  }

  return (
    <div className="min-h-dvh bg-background flex flex-col">
      <nav className="flex items-center justify-between px-6 sm:px-8 py-4 border-b border-border sticky top-0 z-30 bg-background/95 backdrop-blur-sm">
        <Link href="/upload">
          <Logo iconSize={20} />
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <UserNav />
        </div>
      </nav>

      <main className="flex-1 max-w-5xl mx-auto w-full px-6 py-10">
        <div className="mb-8 animate-fade-in-up">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Analysis history</h1>
          <p className="text-sm text-muted-foreground mt-1.5">
            All datasets you&apos;ve analysed. Click any card to reopen.
          </p>
        </div>

        {isLoading && <HistorySkeletons />}

        {error && (
          <div className="rounded-xl border border-destructive/20 bg-destructive/5 px-5 py-4 text-sm text-destructive">
            Failed to load history. Try refreshing the page.
          </div>
        )}

        {analyses && analyses.length === 0 && (
          <div className="flex flex-col items-center justify-center py-24 text-center space-y-4 animate-fade-in">
            <div className="h-14 w-14 rounded-2xl bg-secondary flex items-center justify-center">
              <UploadIcon className="h-6 w-6 text-muted-foreground" />
            </div>
            <div>
              <p className="font-semibold text-foreground">No analyses yet</p>
              <p className="text-sm text-muted-foreground mt-1">Upload your first dataset to get started.</p>
            </div>
            <button
              onClick={() => router.push("/upload")}
              className="mt-2 rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background hover:opacity-85 transition-opacity cursor-pointer"
            >
              Upload a dataset
            </button>
          </div>
        )}

        {analyses && analyses.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 animate-fade-in-up animation-delay-100">
            {analyses.map((item) => (
              <AnalysisCard
                key={item.id}
                item={item}
                onOpen={handleOpen}
                loading={loadingId === item.id}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
