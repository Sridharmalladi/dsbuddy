"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { getSupabaseClient, supabaseConfigured } from "@/lib/supabase";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2Icon, CheckIcon } from "lucide-react";

const FEATURES = [
  { label: "Statistical profile", desc: "Missing values, skew, outliers — per column." },
  { label: "Baseline ML models", desc: "Logistic regression, random forest, gradient boosting." },
  { label: "Ask your data anything", desc: "AI chat grounded in your actual dataset." },
];

function BrandPanel() {
  return (
    <div className="hidden lg:flex flex-col justify-between h-full bg-slate-950 text-white p-12 relative overflow-hidden">
      {/* subtle grid texture */}
      <div
        className="absolute inset-0 opacity-[0.03]"
        style={{
          backgroundImage: "linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)",
          backgroundSize: "40px 40px",
        }}
      />

      <div className="relative">
        <div className="mb-16">
          <Logo iconSize={22} wordmarkClass="text-sm" light />
        </div>

        <h2 className="text-3xl font-bold leading-tight text-white mb-3">
          Turn a CSV into<br />answers in minutes.
        </h2>
        <p className="text-sm text-white/50 leading-relaxed max-w-xs">
          No code. No setup. Upload your dataset and get a full analysis with AI-powered insights.
        </p>

        <div className="mt-10 space-y-5">
          {FEATURES.map((f) => (
            <div key={f.label} className="flex items-start gap-3">
              <div className="mt-0.5 h-5 w-5 rounded-full bg-white/10 flex items-center justify-center shrink-0">
                <CheckIcon className="h-3 w-3 text-white/70" />
              </div>
              <div>
                <p className="text-sm font-medium text-white/90">{f.label}</p>
                <p className="text-xs text-white/40 mt-0.5">{f.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom quote */}
      <p className="relative text-xs text-white/25 max-w-xs leading-relaxed">
        Designed for business analysts and PMs who want fast insight without writing a single line of code.
      </p>
    </div>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next") ?? "/upload";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!supabaseConfigured) {
      setError("Sign-in isn't available yet — authentication isn't configured.");
      return;
    }

    setLoading(true);
    try {
      const { error: authError } = await getSupabaseClient().auth.signInWithPassword({ email, password });
      if (authError) throw authError;
      router.push(next);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogle() {
    setError(null);

    if (!supabaseConfigured) {
      setError("Sign-in isn't available yet — authentication isn't configured.");
      return;
    }

    setOauthLoading(true);
    try {
      const { error: authError } = await getSupabaseClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
      });
      if (authError) throw authError;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Google sign-in failed.");
      setOauthLoading(false);
    }
  }

  return (
    <div className="flex flex-col justify-center px-8 py-12 sm:px-12 lg:px-16 animate-fade-in-up">
      {/* Mobile logo */}
      <div className="flex lg:hidden mb-10">
        <Logo iconSize={18} />
      </div>

      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Sign in</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          No account?{" "}
          <Link href="/signup" className="text-foreground underline underline-offset-4 hover:opacity-70 transition-opacity">
            Create one free
          </Link>
        </p>

        <form onSubmit={handleLogin} className="mt-8 space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="email" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Email
            </Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="h-10 bg-background border-border/70 focus-visible:ring-1 focus-visible:ring-ring"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="password" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                Password
              </Label>
            </div>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="h-10 bg-background border-border/70 focus-visible:ring-1 focus-visible:ring-ring"
            />
          </div>

          {error && (
            <p className="text-sm text-destructive rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-10 flex items-center justify-center gap-2 rounded-md bg-foreground text-background text-sm font-medium hover:opacity-85 active:scale-[0.98] transition-all disabled:opacity-40 cursor-pointer"
          >
            {loading && <Loader2Icon className="h-4 w-4 animate-spin" />}
            Sign in
          </button>
        </form>

        <div className="mt-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-border" />
          <span className="text-xs text-muted-foreground">or</span>
          <div className="h-px flex-1 bg-border" />
        </div>

        <button
          onClick={handleGoogle}
          disabled={oauthLoading}
          type="button"
          className="mt-4 w-full h-10 flex items-center justify-center gap-2.5 rounded-md border border-border bg-background text-sm font-medium text-foreground hover:bg-secondary active:scale-[0.98] transition-all disabled:opacity-40 cursor-pointer"
        >
          {oauthLoading ? (
            <Loader2Icon className="h-4 w-4 animate-spin" />
          ) : (
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden>
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
            </svg>
          )}
          Continue with Google
        </button>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-dvh grid lg:grid-cols-[420px_1fr]">
      <BrandPanel />
      <Suspense fallback={<div className="flex items-center justify-center"><Loader2Icon className="h-5 w-5 animate-spin text-muted-foreground" /></div>}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
