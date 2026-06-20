"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/lib/store";
import type { SemanticLabel } from "@/lib/types";

export type FeatureNodeData = {
  name: string;
  importance: number;
  semantic_label: SemanticLabel | null;
};

const IMPORTANCE_STYLES = {
  high: "bg-green-50 border-green-400 text-green-900 dark:bg-green-900/30 dark:border-green-600 dark:text-green-200",
  medium: "bg-yellow-50 border-yellow-400 text-yellow-900 dark:bg-yellow-900/30 dark:border-yellow-600 dark:text-yellow-200",
  low: "bg-muted border-border text-muted-foreground",
};

const SEMANTIC_BADGE_STYLES: Partial<Record<SemanticLabel, string>> = {
  LEAKAGE: "bg-red-100 text-red-800 border-red-300 dark:bg-red-900/30 dark:text-red-400",
  ID: "bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-900/30 dark:text-purple-400",
  DATE: "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-900/30 dark:text-blue-400",
  TARGET: "bg-green-100 text-green-800 border-green-300 dark:bg-green-900/30 dark:text-green-400",
};

function importanceTier(score: number): keyof typeof IMPORTANCE_STYLES {
  if (score > 0.6) return "high";
  if (score > 0.3) return "medium";
  return "low";
}

export function FeatureNode({ data, selected }: NodeProps & { data: FeatureNodeData }) {
  const setSelectedFeature = useAppStore((s) => s.setSelectedFeature);
  const tier = importanceTier(data.importance);
  const showBadge =
    data.semantic_label !== null &&
    data.semantic_label !== "UNKNOWN" &&
    data.semantic_label !== "NUMERIC" &&
    data.semantic_label !== "CATEGORICAL";

  return (
    <div
      onClick={() => setSelectedFeature(data.name)}
      className={cn(
        "rounded-md border-2 px-3 py-1.5 cursor-pointer transition-all min-w-[80px] max-w-[140px]",
        IMPORTANCE_STYLES[tier],
        selected && "ring-2 ring-ring ring-offset-1"
      )}
    >
      <Handle type="target" position={Position.Left} className="!bg-border" />

      <p
        className="text-[10px] font-semibold truncate leading-tight"
        title={data.name}
      >
        {data.name}
      </p>

      <p className="text-[9px] opacity-60 leading-none mt-0.5">
        {(data.importance * 100).toFixed(0)}% imp.
      </p>

      {showBadge && (
        <Badge
          variant="outline"
          className={cn(
            "text-[8px] px-1 py-0 mt-1 h-4 leading-none",
            data.semantic_label && SEMANTIC_BADGE_STYLES[data.semantic_label]
          )}
        >
          {data.semantic_label}
        </Badge>
      )}

      <Handle type="source" position={Position.Right} className="!bg-border" />
    </div>
  );
}
