import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { QualityBadge, deriveQualityTier } from "./QualityBadge";
import type { AnalyzeResponse } from "@/lib/types";

const SEMANTIC_COLORS: Record<string, string> = {
  ID: "bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-900/30 dark:text-purple-400",
  DATE: "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400",
  TARGET: "bg-green-100 text-green-800 border-green-200 dark:bg-green-900/30 dark:text-green-400",
  LEAKAGE: "bg-red-100 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-400",
  CATEGORICAL: "bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-900/30 dark:text-orange-400",
  NUMERIC: "bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-900/30 dark:text-sky-400",
  TEXT: "bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-400",
  BINARY: "bg-teal-100 text-teal-800 border-teal-200 dark:bg-teal-900/30 dark:text-teal-400",
  UNKNOWN: "bg-muted text-muted-foreground",
};

function StatRow({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-xs font-medium text-right">{value}</span>
    </div>
  );
}

interface DatasetSummaryCardProps {
  result: AnalyzeResponse;
}

export function DatasetSummaryCard({ result }: DatasetSummaryCardProps) {
  const { file_info, profile, semantic_labels } = result;

  const avgMissing =
    profile && profile.columns.length > 0
      ? profile.columns.reduce((sum, c) => sum + c.missing_pct, 0) /
        profile.columns.length
      : null;

  const qualityTier =
    avgMissing !== null ? deriveQualityTier(avgMissing) : "unknown";

  return (
    <Card className="h-fit">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <CardTitle className="text-sm font-semibold leading-tight">
            {file_info.filename}
          </CardTitle>
          <QualityBadge tier={qualityTier} />
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Core stats */}
        <div className="space-y-2">
          <StatRow
            label="Rows"
            value={file_info.row_count.toLocaleString()}
          />
          <StatRow
            label="Columns"
            value={file_info.column_count.toLocaleString()}
          />
          <StatRow
            label="File size"
            value={`${(file_info.size_bytes / 1024 / 1024).toFixed(2)} MB`}
          />
          {avgMissing !== null && (
            <StatRow
              label="Avg missing"
              value={`${avgMissing.toFixed(1)}%`}
            />
          )}
          {profile?.sampled && (
            <StatRow
              label="Sampled rows"
              value={profile.sample_rows.toLocaleString()}
            />
          )}
        </div>

        <Separator />

        {/* Class distribution */}
        {profile?.class_distribution && (
          <>
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                Class distribution
              </p>
              {Object.entries(profile.class_distribution.counts)
                .sort(([, a], [, b]) => b - a)
                .slice(0, 5)
                .map(([cls, count]) => (
                  <div
                    key={cls}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="text-xs truncate max-w-[100px]" title={cls}>
                      {cls}
                    </span>
                    <span className="text-xs font-medium">
                      {count.toLocaleString()}
                    </span>
                  </div>
                ))}
              {profile.class_distribution.imbalanced && (
                <Badge
                  variant="outline"
                  className="text-[10px] border-yellow-300 bg-yellow-50 text-yellow-800 dark:bg-yellow-900/20 dark:text-yellow-400"
                >
                  Imbalanced
                </Badge>
              )}
            </div>
            <Separator />
          </>
        )}

        {/* Semantic labels */}
        {semantic_labels && Object.keys(semantic_labels).length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Semantic labels
            </p>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(semantic_labels)
                .filter(([, label]) => label !== "UNKNOWN")
                .map(([col, label]) => (
                  <Badge
                    key={col}
                    variant="outline"
                    className={`text-[10px] max-w-[120px] truncate ${
                      SEMANTIC_COLORS[label] ?? SEMANTIC_COLORS.UNKNOWN
                    }`}
                    title={`${col}: ${label}`}
                  >
                    {col}
                    <span className="ml-1 opacity-70">· {label}</span>
                  </Badge>
                ))}
            </div>
          </div>
        )}

        {/* Top correlations */}
        {profile?.top_correlations && profile.top_correlations.length > 0 && (
          <>
            <Separator />
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                Top correlations with target
              </p>
              {profile.top_correlations.slice(0, 5).map((edge) => (
                <div
                  key={edge.column}
                  className="flex items-center justify-between gap-2"
                >
                  <span
                    className="text-xs truncate max-w-[120px]"
                    title={edge.column}
                  >
                    {edge.column}
                  </span>
                  <span
                    className={`text-xs font-mono font-medium ${
                      Math.abs(edge.correlation) > 0.5
                        ? "text-green-700 dark:text-green-400"
                        : "text-muted-foreground"
                    }`}
                  >
                    {edge.correlation >= 0 ? "+" : ""}
                    {edge.correlation.toFixed(3)}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function DatasetSummaryCardSkeleton() {
  return (
    <Card className="h-fit">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-5 w-16 rounded-full" />
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex justify-between">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-3 w-14" />
          </div>
        ))}
        <Separator />
        <div className="space-y-2">
          <Skeleton className="h-3 w-24" />
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-5 w-20 rounded-full" />
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
