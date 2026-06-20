"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Dashboard render error:", error);
  }, [error]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-6 p-8 bg-background">
      <div className="space-y-2 text-center">
        <h2 className="text-xl font-semibold text-destructive">Dashboard crashed</h2>
        <p className="text-sm text-muted-foreground max-w-md">
          A component threw an error during render. The message below shows the exact cause.
        </p>
      </div>
      <pre className="text-xs bg-muted border border-border rounded-lg p-4 max-w-2xl w-full overflow-auto whitespace-pre-wrap text-left font-mono">
        {error.message}
        {"\n\n"}
        {error.stack}
      </pre>
      <Button onClick={reset} variant="outline">Try again</Button>
    </div>
  );
}
