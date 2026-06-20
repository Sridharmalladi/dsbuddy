"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { analyzeDataset, ApiError } from "@/lib/api";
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

// Simulated step progression while the backend request is in-flight.
const STEP_DELAYS: { step: UploadStep; delay: number }[] = [
  { step: "uploading", delay: 0 },
  { step: "scanning", delay: 1500 },
  { step: "profiling", delay: 3500 },
  { step: "reasoning", delay: 6000 },
];

export default function UploadPage() {
  const router = useRouter();
  const { setResult, setUploadStep, uploadStep } = useAppStore();

  const [file, setFile] = useState<File | null>(null);
  const [targetColumn, setTargetColumn] = useState("");
  const [problemType, setProblemType] = useState<ProblemType>("classification");
  const [domain, setDomain] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const stepTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  function clearStepTimers() {
    stepTimersRef.current.forEach(clearTimeout);
    stepTimersRef.current = [];
  }

  function startStepSimulation() {
    clearStepTimers();
    STEP_DELAYS.forEach(({ step, delay }) => {
      const id = setTimeout(() => setUploadStep(step), delay);
      stepTimersRef.current.push(id);
    });
  }

  useEffect(() => () => clearStepTimers(), []);

  const mutation = useMutation({
    mutationFn: () =>
      analyzeDataset(file!, targetColumn, problemType, domain || undefined),

    onMutate: () => {
      setErrorMessage(null);
      startStepSimulation();
    },

    onSuccess: (data) => {
      clearStepTimers();
      // Use the filename as a simple session id until backend assigns one
      const sessionId = `session_${Date.now()}`;
      setResult(data, sessionId);
      router.push("/dashboard");
    },

    onError: (err) => {
      clearStepTimers();
      setUploadStep("error");
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Something went wrong. Is the backend running?");
      }
    },
  });

  const isRunning = mutation.isPending;
  const canSubmit = file !== null && targetColumn.trim() !== "" && !isRunning;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    mutation.mutate();
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 sm:p-8 bg-background transition-colors duration-200">
      {/* Theme toggle — top right */}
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
                  <span className="text-muted-foreground text-xs">
                    (optional)
                  </span>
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

              {/* Progress stepper */}
              {uploadStep !== "idle" && uploadStep !== "error" && (
                <div className="flex justify-center py-2">
                  <ProgressStepper currentStep={uploadStep} />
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
