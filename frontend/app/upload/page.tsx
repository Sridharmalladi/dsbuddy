"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { analyzeDatasetStream } from "@/lib/api";
import { useAppStore } from "@/lib/store";
import type { ProblemType, UploadStep } from "@/lib/types";
import { DropZone } from "@/components/upload/DropZone";
import { ProgressStepper } from "@/components/upload/ProgressStepper";
import { SampleDatasets } from "@/components/upload/SampleDatasets";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { AlertCircleIcon } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";

const SSE_STEP_MAP: Record<string, UploadStep> = {
  scanning: "scanning",
  scanning_done: "scanning",
  profiling: "profiling",
  profiling_done: "profiling",
  graph: "graph",
  graph_done: "graph",
  training: "training",
  training_done: "training",
  reasoning: "reasoning",
  done: "done",
  error: "error",
};

const DOMAINS = [
  "Healthcare",
  "Finance",
  "E-commerce",
  "Marketing",
  "Real Estate",
  "Education",
  "Technology",
  "Manufacturing",
  "Other",
];

const PROBLEM_TYPES: { value: ProblemType; label: string }[] = [
  { value: "classification", label: "Classification" },
  { value: "regression", label: "Regression" },
  { value: "clustering", label: "Clustering" },
  { value: "unknown", label: "Unknown" },
];

export default function UploadPage() {
  const router = useRouter();
  const { setResult, setUploadStep, uploadStep } = useAppStore();

  const [file, setFile] = useState<File | null>(null);
  const [targetColumn, setTargetColumn] = useState("");
  const [problemType, setProblemType] = useState<ProblemType>("classification");
  const [domain, setDomain] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [liveMessage, setLiveMessage] = useState<string>("");

  const runAnalysis = useCallback(
    async (f: File, target: string, ptype: ProblemType, dom: string) => {
      setIsRunning(true);
      setErrorMessage(null);
      setLiveMessage("");
      setUploadStep("uploading");

      try {
        for await (const event of analyzeDatasetStream(f, target, ptype, dom || undefined)) {
          if (event.step === "done") {
            setUploadStep("done");
            const sessionId = `session_${Date.now()}`;
            setResult(event.data, sessionId);
            router.push("/dashboard");
            return;
          } else if (event.step === "error") {
            setErrorMessage(event.message || "Analysis failed — check the backend logs.");
            setUploadStep("error");
            return;
          } else {
            const mapped = SSE_STEP_MAP[event.step] ?? "uploading";
            setUploadStep(mapped);
            setLiveMessage(event.message ?? "");
          }
        }
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Something went wrong. Is the backend running?"
        );
        setUploadStep("error");
      } finally {
        setIsRunning(false);
      }
    },
    [router, setResult, setUploadStep]
  );

  const canSubmit = file !== null && targetColumn.trim() !== "" && !isRunning;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    runAnalysis(file!, targetColumn, problemType, domain);
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 sm:p-8 bg-background transition-colors duration-200">
      {/* Theme toggle */}
      <div className="fixed top-4 right-4">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-xl space-y-6">
        <div className="text-center space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">
            Data Science Buddy
          </h1>
          <p className="text-sm text-muted-foreground">
            Upload a dataset and get AI-powered analysis instantly.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Upload Dataset</CardTitle>
            <CardDescription>
              CSV, Excel, or Parquet · max 100 MB · max 200 columns
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Drop zone */}
              <DropZone
                file={file}
                onFileSelect={setFile}
                onFileClear={() => setFile(null)}
                disabled={isRunning}
              />

              {/* Sample datasets */}
              {!file && (
                <SampleDatasets
                  disabled={isRunning}
                  onSelect={(sampleFile, targetCol, probType, dom) => {
                    setFile(sampleFile);
                    setTargetColumn(targetCol);
                    setProblemType(probType);
                    setDomain(dom);
                  }}
                />
              )}

              {/* Target column */}
              <div className="space-y-1.5">
                <Label htmlFor="target-column">
                  Target column{" "}
                  <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="target-column"
                  placeholder="e.g. price, churn, label"
                  value={targetColumn}
                  onChange={(e) => setTargetColumn(e.target.value)}
                  disabled={isRunning}
                />
              </div>

              {/* Problem type */}
              <div className="space-y-1.5">
                <Label>Problem type</Label>
                <ToggleGroup
                  type="single"
                  value={problemType}
                  onValueChange={(v) => {
                    if (v) setProblemType(v as ProblemType);
                  }}
                  disabled={isRunning}
                  className="justify-start flex-wrap gap-2"
                >
                  {PROBLEM_TYPES.map(({ value, label }) => (
                    <ToggleGroupItem
                      key={value}
                      value={value}
                      aria-label={label}
                      className="text-xs"
                    >
                      {label}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>

              {/* Domain (optional) */}
              <div className="space-y-1.5">
                <Label htmlFor="domain">
                  Domain{" "}
                  <span className="text-muted-foreground text-xs">(optional)</span>
                </Label>
                <Select
                  value={domain}
                  onValueChange={setDomain}
                  disabled={isRunning}
                >
                  <SelectTrigger id="domain">
                    <SelectValue placeholder="Select a domain…" />
                  </SelectTrigger>
                  <SelectContent>
                    {DOMAINS.map((d) => (
                      <SelectItem key={d} value={d}>
                        {d}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Progress stepper — SSE-driven */}
              {uploadStep !== "idle" && uploadStep !== "error" && (
                <div className="py-2">
                  <ProgressStepper currentStep={uploadStep} message={liveMessage} />
                </div>
              )}

              {/* Error */}
              {errorMessage && (
                <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                  <AlertCircleIcon className="h-4 w-4 mt-0.5 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Submit */}
              <Button
                type="submit"
                disabled={!canSubmit}
                className="w-full"
              >
                {isRunning ? "Analysing…" : "Analyse Dataset"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
