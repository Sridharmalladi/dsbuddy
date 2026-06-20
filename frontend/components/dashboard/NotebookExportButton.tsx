"use client";

import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { generateNotebook, ApiError } from "@/lib/api";
import { useAppStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { DownloadIcon, LoaderIcon } from "lucide-react";
import type { AnalyzeResponse } from "@/lib/types";

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

interface NotebookExportButtonProps {
  result: AnalyzeResponse;
}

export function NotebookExportButton({ result }: NotebookExportButtonProps) {
  const sessionId = useAppStore((s) => s.sessionId);

  const mutation = useMutation({
    mutationFn: () =>
      generateNotebook({
        session_id: sessionId ?? "default",
        summary: result.insights?.summary ?? `Analysis of ${result.file_info.filename}`,
        insights: result.insights,
      }),

    onSuccess: (blob) => {
      triggerDownload(blob, "dsbuddy_analysis.ipynb");
      toast.success("Notebook downloaded", {
        description: "dsbuddy_analysis.ipynb saved to your downloads folder.",
      });
    },

    onError: (err) => {
      const message =
        err instanceof ApiError
          ? err.message
          : "Failed to generate notebook. Is the backend running?";
      toast.error("Export failed", { description: message });
    },
  });

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => mutation.mutate()}
      disabled={mutation.isPending}
      className="gap-1.5"
    >
      {mutation.isPending ? (
        <LoaderIcon className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <DownloadIcon className="h-3.5 w-3.5" />
      )}
      {mutation.isPending ? "Generating…" : "Export Notebook"}
    </Button>
  );
}
