"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { listAnalyses } from "@/lib/api";
import { openAnalysis } from "@/lib/openAnalysis";
import { useAppStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { HistoryIcon, Loader2Icon, GitBranchIcon } from "lucide-react";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/**
 * Compact nav dropdown for jumping between past analyses — the same data
 * as /history, surfaced where the user already is instead of requiring a
 * detour. Root sessions only (what-if reruns nest under /history itself);
 * this stays a quick-jump list, not a second full browser.
 */
export function SessionSwitcher() {
  const router = useRouter();
  const { hydrateSession, resetChat, loadHistory, analysisId } = useAppStore();
  const [open, setOpen] = useState(false);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const { data: analyses } = useQuery({
    queryKey: ["analyses"],
    queryFn: listAnalyses,
    enabled: open,
  });

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    if (open) document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [open]);

  const roots = (analyses ?? []).filter((a) => !a.parent_analysis_id).slice(0, 6);
  const rerunCount = new Map<string, number>();
  for (const a of analyses ?? []) {
    if (a.parent_analysis_id) {
      rerunCount.set(a.parent_analysis_id, (rerunCount.get(a.parent_analysis_id) ?? 0) + 1);
    }
  }

  async function handleOpen(id: string) {
    if (loadingId) return;
    setLoadingId(id);
    try {
      await openAnalysis(id, { hydrateSession, resetChat, loadHistory });
      setOpen(false);
      router.push("/dashboard");
    } finally {
      setLoadingId(null);
    }
  }

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-secondary/60 transition-colors cursor-pointer"
        aria-label="Past sessions"
      >
        <HistoryIcon className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Sessions</span>
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-72 rounded-lg border border-border bg-background shadow-lg z-50 py-1.5 animate-fade-in">
          {!analyses ? (
            <div className="px-3.5 py-6 flex justify-center">
              <Loader2Icon className="h-4 w-4 animate-spin text-muted-foreground" />
            </div>
          ) : roots.length === 0 ? (
            <p className="px-3.5 py-4 text-xs text-muted-foreground">No past sessions yet.</p>
          ) : (
            <div className="space-y-0.5">
              {roots.map((item) => {
                const reruns = rerunCount.get(item.id) ?? 0;
                const isCurrent = item.id === analysisId;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleOpen(item.id)}
                    disabled={loadingId === item.id}
                    className={cn(
                      "w-full flex items-center justify-between gap-2 px-3.5 py-2 text-left hover:bg-secondary/50 transition-colors cursor-pointer disabled:opacity-50",
                      isCurrent && "bg-secondary/40"
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block text-xs font-medium text-foreground truncate">
                        {item.filename}
                      </span>
                      <span className="flex items-center gap-1.5 text-[10px] text-muted-foreground/70 mt-0.5">
                        {formatDate(item.created_at)}
                        {reruns > 0 && (
                          <span className="flex items-center gap-0.5">
                            <GitBranchIcon className="h-2.5 w-2.5" />
                            {reruns}
                          </span>
                        )}
                      </span>
                    </span>
                    {loadingId === item.id && <Loader2Icon className="h-3 w-3 animate-spin shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
          <div className="border-t border-border/60 mt-1.5 pt-1.5 px-1.5">
            <Link
              href="/history"
              onClick={() => setOpen(false)}
              className="block px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              View all sessions →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
