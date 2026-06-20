import { CheckIcon, LoaderIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { UploadStep } from "@/lib/types";

const STEPS: { key: UploadStep; label: string }[] = [
  { key: "uploading", label: "Uploading" },
  { key: "scanning", label: "Scanning" },
  { key: "profiling", label: "Profiling" },
  { key: "reasoning", label: "Reasoning" },
  { key: "done", label: "Done" },
];

const STEP_ORDER: UploadStep[] = [
  "uploading",
  "scanning",
  "profiling",
  "reasoning",
  "done",
];

function stepIndex(step: UploadStep): number {
  return STEP_ORDER.indexOf(step);
}

interface ProgressStepperProps {
  currentStep: UploadStep;
}

export function ProgressStepper({ currentStep }: ProgressStepperProps) {
  if (currentStep === "idle" || currentStep === "error") return null;

  const currentIdx = stepIndex(currentStep);

  return (
    <div className="flex items-center gap-0">
      {STEPS.map((step, idx) => {
        const isDone = idx < currentIdx || currentStep === "done";
        const isActive = idx === currentIdx && currentStep !== "done";
        const isPending = idx > currentIdx;

        return (
          <div key={step.key} className="flex items-center">
            {/* Step circle */}
            <div className="flex flex-col items-center gap-1">
              <div
                className={cn(
                  "flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-medium transition-colors",
                  isDone &&
                    "border-primary bg-primary text-primary-foreground",
                  isActive &&
                    "border-primary bg-background text-primary",
                  isPending &&
                    "border-muted-foreground/30 bg-background text-muted-foreground/50"
                )}
              >
                {isDone ? (
                  <CheckIcon className="h-3.5 w-3.5" />
                ) : isActive ? (
                  <LoaderIcon className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  idx + 1
                )}
              </div>
              <span
                className={cn(
                  "text-[10px] font-medium whitespace-nowrap",
                  isDone && "text-primary",
                  isActive && "text-primary",
                  isPending && "text-muted-foreground/50"
                )}
              >
                {step.label}
              </span>
            </div>

            {/* Connector line (not after last) */}
            {idx < STEPS.length - 1 && (
              <div
                className={cn(
                  "h-0.5 w-8 sm:w-12 mx-1 mb-5 transition-colors",
                  idx < currentIdx || currentStep === "done"
                    ? "bg-primary"
                    : "bg-muted-foreground/20"
                )}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
