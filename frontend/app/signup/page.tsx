"use client";

import { useState } from "react";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { getSupabaseClient, supabaseConfigured } from "@/lib/supabase";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2Icon, CheckIcon, MailIcon } from "lucide-react";

const FEATURES = [
  { label: "Statistical profile", desc: "Missing values, skew, outliers — per column." },
  { label: "Baseline ML models", desc: "Logistic regression, random forest, gradient boosting." },
  { label: "Ask your data anything", desc: "AI chat grounded in your actual dataset." },
];

function BrandPanel() {
  return (
    <div className="hidden lg:flex flex-col justify-between h-full bg-slate-950 text-white p-12 relative overflow-hidden">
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
          Your data deserves<br />better than a spreadsheet.
        </h2>
        <p className="text-sm text-white/50 leading-relaxed max-w-xs">
          Upload once, get a statistical profile, trained models, and AI-powered findings — in under a minute.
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

      <p className="relative text-xs text-white/25 max-w-xs leading-relaxed">
        Designed for business analysts and PMs who want fast insight without writing a single line of code.
      </p>
    </div>
  );
}

export default function SignupPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password !== confirm) {
      setError("Passwords don't match.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    if (!supabaseConfigured) {
      setError("Sign-up isn't available yet — authentication isn't configured.");
      return;
    }

    setLoading(true);
    try {
      const { error: authError } = await getSupabaseClient().auth.signUp({
        email,
        password,
        options: { emailRedirectTo: `${window.location.origin}/upload` },
      });
      if (authError) throw authError;
      setSuccess(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Sign-up failed.");
    } finally {
      setLoading(false);
    }
  }

  if (success) {
    return (
      <div className="min-h-dvh grid lg:grid-cols-[420px_1fr]">
        <BrandPanel />
        <div className="flex items-center justify-center px-8 py-12 animate-fade-in">
          <div className="w-full max-w-sm text-center space-y-4">
            <div className="mx-auto h-12 w-12 rounded-full bg-secondary flex items-center justify-center">
              <MailIcon className="h-5 w-5 text-muted-foreground" />
            </div>
            <h2 className="text-xl font-bold tracking-tight">Check your email</h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              We sent a confirmation link to{" "}
              <span className="font-medium text-foreground">{email}</span>.
              <br />Click it to activate your account.
            </p>
            <Link
              href="/login"
              className="inline-block text-sm text-muted-foreground hover:text-foreground underline underline-offset-4 transition-colors"
            >
              Back to sign in
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh grid lg:grid-cols-[420px_1fr]">
      <BrandPanel />

      <div className="flex flex-col justify-center px-8 py-12 sm:px-12 lg:px-16 animate-fade-in-up">
        {/* Mobile logo */}
        <div className="flex lg:hidden mb-10">
          <Logo iconSize={18} />
        </div>

        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Create account</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Already have one?{" "}
            <Link href="/login" className="text-foreground underline underline-offset-4 hover:opacity-70 transition-opacity">
              Sign in
            </Link>
          </p>

          <form onSubmit={handleSignup} className="mt-8 space-y-5">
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
              <Label htmlFor="password" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                Password
              </Label>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 8 characters"
                className="h-10 bg-background border-border/70 focus-visible:ring-1 focus-visible:ring-ring"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="confirm" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                Confirm password
              </Label>
              <Input
                id="confirm"
                type="password"
                autoComplete="new-password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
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
              Create account
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-muted-foreground">
            Free to use. No credit card required.
          </p>
        </div>
      </div>
    </div>
  );
}
