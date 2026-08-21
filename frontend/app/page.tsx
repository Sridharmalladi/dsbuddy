"use client";

import Link from "next/link";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { cn } from "@/lib/utils";

const SAMPLES = [
  { tag: "Classification", name: "Spotify Tracks 2024", meta: "480 rows · target: hit", domain: "Music", featured: true },
  { tag: "Regression", name: "NBA Player Stats 2023–24", meta: "350 rows · target: salary_millions", domain: "Sports", featured: false },
  { tag: "Classification", name: "Mental Health in Tech", meta: "520 rows · target: treatment", domain: "Healthcare", featured: false },
] as const;

const FAQS = [
  { q: "What files can I upload?", a: "CSV, XLSX, or Parquet. If you don't have one handy, try one of the sample datasets above." },
  { q: "Do I need to know how to code?", a: "No. Upload a file, name the column you want to predict or understand, and dsbuddy runs the rest." },
  { q: "What actually happens to my data?", a: "The file is profiled and modeled on the backend. If you're signed in, the results (not the raw file) are saved to your history." },
  { q: "What models does it train?", a: "Logistic regression, random forest, and gradient boosting, plus a baseline that just guesses the majority class — each scored on a 20% test set it never trained on, so you can see whether a model actually beats guessing." },
  { q: "Where do the AI insights come from?", a: "Claude reads the full statistical profile, not your raw rows, and writes the summary, recommendations, and leakage-risk flags." },
  { q: "Can I ask follow-up questions?", a: "Yes, up to 10 per analysis. Ask about data quality, which features matter, or what model to use next." },
] as const;

function scrollTo(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

export default function LandingPage() {
  return (
    <div className="font-manrope min-h-dvh bg-background text-foreground">
      {/* Nav */}
      <div className="sticky top-0 z-40 flex items-center justify-between px-6 sm:px-12 py-4 border-b border-border bg-background/85 backdrop-blur-md">
        <Logo iconSize={34} wordmarkClass="text-xl" />
        <div className="flex items-center gap-7">
          <button onClick={() => scrollTo("how")} className="hidden sm:inline text-sm text-muted-foreground hover:text-foreground transition-colors cursor-pointer">
            How it works
          </button>
          <button onClick={() => scrollTo("samples")} className="hidden sm:inline text-sm text-muted-foreground hover:text-foreground transition-colors cursor-pointer">
            Samples
          </button>
          <button onClick={() => scrollTo("faq")} className="hidden sm:inline text-sm text-muted-foreground hover:text-foreground transition-colors cursor-pointer">
            FAQ
          </button>
          <ThemeToggle />
          <Link
            href="/upload"
            className="rounded-full bg-foreground px-5 py-2 text-sm font-semibold text-background hover:opacity-85 transition-opacity whitespace-nowrap"
          >
            Try it free
          </Link>
        </div>
      </div>

      {/* Hero */}
      <div className="relative overflow-hidden px-6 sm:px-12 pt-20 pb-10 text-center">
        <div className="pointer-events-none absolute -top-24 right-4 h-96 w-96 rounded-full bg-brand opacity-10 blur-[110px]" />
        <div className="pointer-events-none absolute top-32 -left-16 h-80 w-80 rounded-full bg-brand opacity-[0.08] blur-[110px]" />

        <div className="relative mx-auto max-w-3xl">
          <span className="inline-block rounded-full bg-brand-soft px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-brand-text mb-6 animate-fade-in-up animation-delay-100">
            AI dataset analysis
          </span>
          <h1 className="font-heading text-5xl sm:text-6xl font-extrabold leading-[1.08] tracking-tight mb-5 animate-fade-in-up animation-delay-150">
            Drop a file.
            <br />
            <span className="text-foreground/40">Walk out with answers.</span>
          </h1>
          <p className="text-lg leading-relaxed text-muted-foreground max-w-xl mx-auto mb-9 animate-fade-in-up animation-delay-200">
            Upload a spreadsheet and dsbuddy profiles it, models it, and tells you what actually
            matters — in plain English, in under a minute.
          </p>
          <div className="flex items-center justify-center gap-5 animate-fade-in-up animation-delay-300">
            <Link
              href="/upload"
              className="rounded-full bg-brand px-8 py-4 text-sm font-bold text-brand-foreground shadow-[0_12px_28px_-8px_var(--brand-soft)] hover:opacity-90 hover:shadow-[0_16px_34px_-8px_var(--brand-soft)] hover:-translate-y-0.5 transition-all"
            >
              Try it free
            </Link>
            <button
              onClick={() => scrollTo("how")}
              className="text-sm text-muted-foreground border-b border-border pb-0.5 hover:text-foreground transition-colors cursor-pointer"
            >
              See how it works →
            </button>
          </div>
          <p className="mt-11 text-xs text-muted-soft font-mono animate-fade-in-up animation-delay-400">
            200+ statistics · 3 models on a held-out test set · one verdict you can act on
          </p>
        </div>

        {/* Hero preview — mini app window */}
        <div className="relative mx-auto mt-14 max-w-3xl text-left animate-fade-in-up animation-delay-500">
          <div className="rounded border border-border bg-secondary/40 shadow-[0_30px_70px_-30px_rgba(15,23,42,0.25)] p-5 sm:p-6">
            <div className="flex items-center gap-2.5 mb-5">
              <div className="flex gap-1.5">
                <span className="h-2 w-2 rounded-full bg-border" />
                <span className="h-2 w-2 rounded-full bg-border" />
                <span className="h-2 w-2 rounded-full bg-border" />
              </div>
              <span className="text-xs font-mono text-muted-foreground">customer_churn.csv</span>
              <div className="ml-auto flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-green-500 animate-pulse" />
                <span className="text-[11px] font-semibold text-green-600 dark:text-green-400">Live</span>
              </div>
            </div>

            <div className="grid sm:grid-cols-[1.4fr_1fr] gap-3.5 mb-3.5">
              <div className="rounded border border-border bg-background p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-soft mb-2">
                  Feature relationships
                </p>
                <svg width="100%" height="96" viewBox="0 0 220 96" className="overflow-visible">
                  <line x1="20" y1="75" x2="95" y2="20" stroke="var(--brand)" strokeWidth="1.3" opacity="0.55" />
                  <line x1="95" y1="20" x2="165" y2="48" stroke="var(--brand)" strokeWidth="1.3" opacity="0.5" />
                  <line x1="95" y1="20" x2="140" y2="80" stroke="var(--brand)" strokeWidth="1.3" opacity="0.45" />
                  <line x1="20" y1="75" x2="52" y2="12" stroke="#dc2626" strokeWidth="1.3" opacity="0.6" />
                  <circle cx="20" cy="75" r="5" fill="var(--brand)" />
                  <circle cx="95" cy="20" r="5" fill="var(--brand)" />
                  <circle cx="165" cy="48" r="5" fill="var(--brand)" />
                  <circle cx="140" cy="80" r="5" fill="var(--brand)" />
                  <circle cx="52" cy="12" r="5.5" fill="#dc2626" />
                </svg>
              </div>
              <div className="flex flex-col gap-2.5">
                <div className="flex-1 rounded border border-border bg-background p-3.5 flex flex-col justify-center">
                  <p className="text-[10px] text-muted-soft uppercase tracking-wide mb-1">Rows analyzed</p>
                  <p className="font-heading text-2xl font-extrabold">7,043</p>
                </div>
                <div className="flex-1 rounded border border-border bg-background p-3.5 flex flex-col justify-center">
                  <p className="text-[10px] text-muted-soft uppercase tracking-wide mb-1">Best model</p>
                  <p className="font-heading text-2xl font-extrabold text-green-600 dark:text-green-400">86%</p>
                </div>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3.5">
              <div className="rounded border border-border bg-background p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-soft mb-2.5">
                  Model comparison
                </p>
                <div className="space-y-2">
                  {[
                    { name: "Logistic Reg.", pct: 78, tone: "muted" },
                    { name: "Random Forest", pct: 84, tone: "muted" },
                    { name: "Grad. Boosting", pct: 86, tone: "good" },
                  ].map((m) => (
                    <div key={m.name}>
                      <div className="flex justify-between mb-0.5">
                        <span className={cn("text-[11.5px]", m.tone === "good" && "font-semibold")}>{m.name}</span>
                        <span className={cn("text-[11.5px] font-mono", m.tone === "good" ? "text-green-600 dark:text-green-400" : "text-muted-foreground")}>
                          {m.pct}%
                        </span>
                      </div>
                      <div className="h-1 rounded-full bg-border overflow-hidden">
                        <div
                          className={cn("h-full rounded-full", m.tone === "good" ? "bg-green-500" : "bg-muted-soft")}
                          style={{ width: `${m.pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded border border-border bg-background p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-soft mb-2.5">Top finding</p>
                <div className="flex gap-2 items-start">
                  <span className="text-[9.5px] font-extrabold text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-400 px-1.5 py-0.5 rounded shrink-0 mt-px">
                    High
                  </span>
                  <p className="text-xs leading-snug">
                    contract_end_date is 94% correlated with the outcome — likely leakage.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* How it works */}
      <div id="how" className="px-6 sm:px-12 pt-24 pb-24">
        <div className="text-center mb-20">
          <span className="text-xs font-bold uppercase tracking-wider text-brand-text">
            What happens after you hit upload
          </span>
          <h2 className="font-heading text-3xl sm:text-4xl font-extrabold tracking-tight mt-3">
            From raw file to real understanding
          </h2>
        </div>

        <div className="mx-auto max-w-4xl flex flex-col gap-16">
          <Step
            n="01"
            title="Upload dataset"
            desc="Drag a CSV, XLSX, or Parquet in. That's the only manual step in the whole pipeline."
            visual={
              <Panel>
                <div className="rounded-xl border border-dashed border-border p-5 flex items-center gap-3 bg-background">
                  <svg width="28" height="28" viewBox="0 0 20 20" fill="none" className="shrink-0 text-brand">
                    <rect x="3" y="8" width="14" height="9" rx="2" stroke="currentColor" strokeWidth="1.5" />
                    <polyline points="6,7 10,3 14,7" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                    <line x1="10" y1="3" x2="10" y2="12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold font-mono mb-1.5 truncate">customer_churn.csv</p>
                    <div className="h-1 rounded-full bg-border overflow-hidden">
                      <div className="h-full w-full rounded-full bg-brand" />
                    </div>
                  </div>
                  <span className="text-[11px] font-bold text-green-600 dark:text-green-400 shrink-0">100%</span>
                </div>
              </Panel>
            }
          />

          <Step
            n="02"
            title="Validation"
            desc="Before anything runs, we check structure — types, headers, encoding, duplicate columns."
            reverse
            visual={
              <Panel>
                <div className="flex flex-col gap-2.5">
                  {["Headers detected", "Types inferred", "Encoding: UTF-8", "0 duplicate columns"].map((t) => (
                    <div key={t} className="flex items-center gap-2.5">
                      <span className="h-[18px] w-[18px] rounded-full bg-green-50 dark:bg-green-900/20 flex items-center justify-center shrink-0">
                        <CheckIcon />
                      </span>
                      <span className="text-[13px]">{t}</span>
                    </div>
                  ))}
                </div>
              </Panel>
            }
          />

          <Step
            n="03"
            title="AI analysis"
            desc="Claude reads every column and tags what it actually means — currency, category, identifier, date."
            visual={
              <Panel>
                <div className="flex gap-3">
                  <span className="h-[26px] w-[26px] rounded-full bg-brand shrink-0 flex items-center justify-center">
                    <svg width="13" height="13" viewBox="0 0 20 20" fill="none">
                      <circle cx="10" cy="10" r="2.6" fill="white" />
                      <circle cx="4" cy="4" r="1.6" fill="white" opacity="0.7" />
                      <circle cx="16" cy="5" r="1.6" fill="white" opacity="0.7" />
                    </svg>
                  </span>
                  <div className="flex-1 rounded-xl border border-border bg-background px-3.5 py-3">
                    <p className="text-xs font-mono leading-relaxed">
                      Reading tenure_months, monthly_charges, contract_type…
                      <span className="inline-block w-px h-3 bg-foreground ml-0.5 animate-pulse" />
                    </p>
                  </div>
                </div>
              </Panel>
            }
          />

          <Step
            n="04"
            title="Data flow"
            desc="Your data streams through profiling, correlation, and modeling stages — live, not a black box."
            reverse
            visual={
              <Panel>
                <div className="relative h-14 mx-1">
                  <div className="absolute top-[13px] left-0 right-0 h-px bg-border" />
                  <div className="flex justify-between relative">
                    {["Scan", "Profile", "Graph"].map((label) => (
                      <div key={label} className="flex flex-col items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full bg-secondary border-2 border-brand" />
                        <span className="text-[10.5px] text-muted-foreground font-semibold">{label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </Panel>
            }
          />

          <Step
            n="05"
            title="Processing nodes"
            desc="Three models train in parallel, each scored on a 20% test set they never saw during training."
            visual={
              <Panel>
                <div className="space-y-2.5">
                  {[
                    { name: "Logistic Reg.", pct: 78, tone: "muted" },
                    { name: "Random Forest", pct: 84, tone: "muted" },
                    { name: "Grad. Boosting", pct: 86, tone: "good" },
                  ].map((m) => (
                    <div key={m.name}>
                      <div className="flex justify-between mb-1">
                        <span className={cn("text-xs", m.tone === "good" && "font-bold")}>{m.name}</span>
                        <span className={cn("text-xs font-mono", m.tone === "good" ? "text-green-600 dark:text-green-400" : "text-muted-foreground")}>
                          {m.pct}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-border overflow-hidden">
                        <div
                          className={cn("h-full rounded-full", m.tone === "good" ? "bg-green-500" : "bg-muted-soft")}
                          style={{ width: `${m.pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </Panel>
            }
          />

          <Step
            n="06"
            title="Insights"
            desc="Claude reasons over the full profile and ranks what actually matters — and what to fix first."
            reverse
            visual={
              <Panel>
                <div className="flex flex-col gap-2.5">
                  <InsightLine sev="High" text="contract_end_date looks like leakage" tone="bad" />
                  <InsightLine sev="Med" text="76/24 class imbalance on target" tone="warn" />
                  <InsightLine sev="Low" text="monthly_charges is 12% missing" tone="muted" />
                </div>
              </Panel>
            }
          />

          <Step
            n="07"
            title="Interactive dashboards"
            desc="Everything lands in one dashboard — charts, risk flags, and a place to ask follow-up questions."
            visual={
              <Panel>
                <div className="flex items-end gap-1.5 h-14 mb-3">
                  {[40, 70, 55, 90, 34].map((h, i) => (
                    <div
                      key={i}
                      className="flex-1 rounded-t bg-brand"
                      style={{ height: `${h}%`, opacity: 0.35 + i * 0.13 }}
                    />
                  ))}
                </div>
                <div className="flex gap-2">
                  <span className="flex-1 h-2 rounded bg-green-100 dark:bg-green-900/30" />
                  <span className="flex-1 h-2 rounded bg-brand-soft" />
                  <span className="flex-1 h-2 rounded bg-amber-100 dark:bg-amber-900/30" />
                </div>
              </Panel>
            }
          />
        </div>
      </div>

      {/* Samples */}
      <div id="samples" className="bg-muted/40 px-6 sm:px-12 py-20">
        <div className="text-center mb-12">
          <span className="text-xs font-bold uppercase tracking-wider text-brand-text">Try it now</span>
          <h2 className="font-heading text-3xl sm:text-4xl font-extrabold tracking-tight mt-3">
            Fresh datasets, ready to go
          </h2>
        </div>
        <div className="mx-auto max-w-5xl grid grid-cols-1 sm:grid-cols-3 gap-5">
          {SAMPLES.map((s) => (
            <Link
              key={s.name}
              href="/upload"
              className="group rounded-lg border border-border bg-background p-7 hover:border-brand/40 hover:shadow-sm transition-all"
            >
              <div className="flex items-center justify-between mb-4">
                <span className="inline-block rounded-full bg-brand-soft px-3 py-1 text-[11px] font-bold text-brand-text">
                  {s.tag}
                </span>
                {s.featured && (
                  <span className="text-[10px] font-bold text-green-600 dark:text-green-400">FEATURED</span>
                )}
              </div>
              <h3 className="text-lg font-bold mb-2">{s.name}</h3>
              <p className="text-[13px] font-mono text-muted-soft mb-5">{s.meta}</p>
              <div className="flex items-center justify-between text-[12.5px] text-muted-soft">
                <span>{s.domain}</span>
                <span className="text-foreground group-hover:translate-x-0.5 transition-transform">→</span>
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* FAQ */}
      <div id="faq" className="px-6 sm:px-12 py-24">
        <div className="mx-auto max-w-2xl">
          <div className="text-center mb-12">
            <span className="text-xs font-bold uppercase tracking-wider text-brand-text">Questions</span>
            <h2 className="font-heading text-3xl sm:text-4xl font-extrabold tracking-tight mt-3">
              Good to know
            </h2>
          </div>
          <Accordion type="single" collapsible className="w-full">
            {FAQS.map((f, i) => (
              <AccordionItem key={f.q} value={`item-${i}`}>
                <AccordionTrigger className="text-[15.5px] font-semibold">{f.q}</AccordionTrigger>
                <AccordionContent className="text-[14px] leading-relaxed text-muted-foreground">
                  {f.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </div>

      {/* Footer */}
      <div className="border-t border-border px-6 sm:px-12 py-8 flex items-center justify-between flex-wrap gap-3">
        <Logo iconSize={16} wordmarkClass="text-xs" />
        <p className="text-xs text-muted-soft">
          Built for people who&rsquo;d rather understand their data than wrangle it.
        </p>
      </div>
    </div>
  );
}

// ── Shared bits ────────────────────────────────────────────────────────────

function Step({
  n,
  title,
  desc,
  visual,
  reverse = false,
}: {
  n: string;
  title: string;
  desc: string;
  visual: React.ReactNode;
  reverse?: boolean;
}) {
  return (
    <div className="grid md:grid-cols-2 gap-10 md:gap-14 items-center">
      <div className={cn(reverse && "md:order-2")}>
        <span className="font-heading text-sm font-extrabold text-muted-soft">{n}</span>
        <h3 className="font-heading text-2xl font-bold mt-2 mb-2.5">{title}</h3>
        <p className="text-[15px] leading-relaxed text-muted-foreground max-w-sm">{desc}</p>
      </div>
      <div className={cn(reverse && "md:order-1")}>{visual}</div>
    </div>
  );
}

function Panel({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl border border-border bg-secondary/40 p-5">{children}</div>;
}

function CheckIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 20 20" fill="none">
      <polyline points="4,10 8,14 16,5" stroke="#16a34a" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function InsightLine({ sev, text, tone }: { sev: string; text: string; tone: "bad" | "warn" | "muted" }) {
  const toneClasses = {
    bad: "text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-400",
    warn: "text-amber-700 bg-amber-50 dark:bg-amber-900/20 dark:text-amber-400",
    muted: "text-muted-foreground bg-secondary",
  } as const;
  return (
    <div className="flex items-center gap-2.5">
      <span className={cn("text-[9.5px] font-extrabold px-1.5 py-0.5 rounded shrink-0", toneClasses[tone])}>{sev}</span>
      <span className="text-xs">{text}</span>
    </div>
  );
}
