"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAppStore } from "@/lib/store";
import type { ProblemType } from "@/lib/types";
import { AlertCircleIcon, ClockIcon, Loader2Icon, ShieldAlertIcon } from "lucide-react";
import Link from "next/link";
import { ThemeToggle } from "@/components/ThemeToggle";
import { SessionSwitcher } from "@/components/SessionSwitcher";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/Logo";

interface SampleDataset {
  id: string;
  name: string;
  domain: string;
  tag: string;
  filename: string;
  target: string;
  type: ProblemType;
  description: string;
  /** Rendered with a distinct badge — this dataset exists to prove a specific check works. */
  demonstrates?: string;
}

const SAMPLES: SampleDataset[] = [
  {
    id: "spotify", name: "Spotify Tracks 2024", domain: "Music", tag: "Classification",
    filename: "spotify_tracks_2024.csv", target: "hit", type: "classification",
    description: "Predict whether a track becomes a hit from its audio features.",
  },
  {
    id: "nba", name: "NBA Player Stats 2023-24", domain: "Sports", tag: "Regression",
    filename: "nba_stats_2024.csv", target: "salary_millions", type: "regression",
    description: "Predict player salary from season performance stats.",
  },
  {
    id: "mh", name: "Mental Health in Tech", domain: "Healthcare", tag: "Classification",
    filename: "mental_health_tech_2023.csv", target: "treatment", type: "classification",
    description: "Predict whether a tech worker sought treatment from survey responses.",
  },
  {
    id: "loan", name: "Bank Loan Default", domain: "Finance", tag: "Classification",
    filename: "bank_loan_default.csv", target: "default", type: "classification",
    description: "Loan default risk — about 82% of borrowers don't default.",
    demonstrates: "baseline comparison",
  },
  {
    id: "hospital", name: "Hospital Readmission", domain: "Healthcare", tag: "Classification",
    filename: "hospital_readmission.csv", target: "readmitted_30d", type: "classification",
    description: "Predict 30-day readmission — includes one column recorded after the outcome.",
    demonstrates: "leakage detection",
  },
  {
    id: "realestate", name: "Real Estate Prices", domain: "Real Estate", tag: "Regression",
    filename: "real_estate_prices.csv", target: "price_usd", type: "regression",
    description: "Predict home price from size, age, and location.",
  },
  {
    id: "attrition", name: "Employee Attrition", domain: "HR", tag: "Classification",
    filename: "employee_attrition.csv", target: "left_company", type: "classification",
    description: "Predict who's likely to leave from satisfaction and workload signals.",
  },
];

export default function UploadPage() {
  const router = useRouter();
  const setPendingUpload = useAppStore((s) => s.setPendingUpload);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState<string | null>(null);

  async function handleSampleClick(sample: SampleDataset) {
    if (loadingSample) return;
    setErrorMessage(null);
    setLoadingSample(sample.id);
    try {
      const res = await fetch(`/samples/${sample.filename}`);
      const blob = await res.blob();
      const f = new File([blob], sample.filename, { type: "text/csv" });
      setPendingUpload({ file: f, target_column: sample.target, problem_type: sample.type, domain: sample.domain });
      router.push("/pipeline");
    } catch {
      setErrorMessage("Could not load that dataset — try again.");
      setLoadingSample(null);
    }
  }

  return (
    <div className="min-h-dvh bg-background flex flex-col">
      <nav className="flex items-center justify-between px-6 sm:px-8 py-4 border-b border-border sticky top-0 z-30 bg-background/95 backdrop-blur-sm">
        <Link href="/">
          <Logo iconSize={20} />
        </Link>
        <div className="flex items-center gap-2">
          <SessionSwitcher />
          <ThemeToggle />
        </div>
      </nav>

      <div className="flex-1 px-6 py-16">
        <div className="w-full max-w-3xl mx-auto">
          <div className="mb-8 text-center">
            <h1 className="text-2xl font-bold tracking-tight text-foreground mb-2">
              Pick a dataset to analyse
            </h1>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              Runs against a curated set of datasets, not arbitrary uploads — every result on this
              page is reproducible and every dataset below is chosen to show something specific.
            </p>
          </div>

          <div className="mb-8 flex flex-col sm:flex-row gap-3">
            <div className="flex-1 flex items-start gap-2.5 rounded-lg border border-border bg-secondary/40 px-4 py-3 text-xs text-muted-foreground">
              <ClockIcon className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              <span>
                <strong className="text-foreground font-medium">Time-series data isn&apos;t supported.</strong>{" "}
                Model evaluation assumes rows are independent — if row order matters (stock prices,
                sensor logs), results here would be misleading.
              </span>
            </div>
            <div className="flex-1 flex items-start gap-2.5 rounded-lg border border-border bg-secondary/40 px-4 py-3 text-xs text-muted-foreground">
              <ShieldAlertIcon className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              <span>
                <strong className="text-foreground font-medium">Read the dashboard flags.</strong>{" "}
                Every result shows a baseline comparison and held-out test methodology next to the
                scores — a high number next to a weak baseline isn&apos;t the same as a strong model.
              </span>
            </div>
          </div>

          {errorMessage && (
            <div className="mb-6 flex items-start gap-2.5 rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              <AlertCircleIcon className="h-4 w-4 mt-0.5 shrink-0" />
              {errorMessage}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-3">
            {SAMPLES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => handleSampleClick(s)}
                disabled={!!loadingSample}
                className={cn(
                  "group flex flex-col gap-2 rounded-lg border border-border bg-background px-4 py-3.5 text-left transition-all hover:border-foreground/20 hover:shadow-sm active:scale-[0.99] disabled:opacity-40 cursor-pointer",
                  loadingSample === s.id && "opacity-60"
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium text-foreground">{s.name}</p>
                    <p className="text-[11px] text-muted-foreground/70 mt-0.5">{s.domain}</p>
                  </div>
                  {loadingSample === s.id ? (
                    <Loader2Icon className="h-3.5 w-3.5 animate-spin text-muted-foreground shrink-0" />
                  ) : (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/20 dark:text-blue-400 dark:border-blue-800 shrink-0">
                      {s.tag}
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">{s.description}</p>
                <div className="flex items-center gap-2 mt-0.5">
                  <p className="text-[11px] text-muted-foreground/60">
                    Target: <code className="font-mono">{s.target}</code>
                  </p>
                  {s.demonstrates && (
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-800">
                      demonstrates {s.demonstrates}
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}