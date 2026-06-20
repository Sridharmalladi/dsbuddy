// TypeScript interfaces mirroring backend Pydantic v2 models exactly.
// Update this file whenever backend/app/models/responses.py or requests.py changes.

// ── Enums ─────────────────────────────────────────────────────────────────────

export type ProblemType = "classification" | "regression" | "clustering" | "unknown";

export type SemanticLabel =
  | "ID"
  | "DATE"
  | "TARGET"
  | "LEAKAGE"
  | "CATEGORICAL"
  | "NUMERIC"
  | "TEXT"
  | "BINARY"
  | "UNKNOWN";

export type RiskSeverity = "low" | "medium" | "high" | "critical";

// ── File / Upload ──────────────────────────────────────────────────────────────

export interface FileInfo {
  filename: string;
  size_bytes: number;
  row_count: number;
  column_count: number;
  columns: string[];
}

export interface ErrorResponse {
  error: string;
  code: string;
  where: string;
}

// ── Profiler ───────────────────────────────────────────────────────────────────

export interface ColumnProfile {
  name: string;
  dtype: string;
  missing_pct: number;
  mean: number | null;
  std: number | null;
  skew: number | null;
  outlier_count: number | null;
  top_values: Record<string, number> | null;
}

export interface CorrelationEdge {
  column: string;
  correlation: number;
}

export interface MutualInfoScore {
  column: string;
  score: number;
}

export interface ClassDistribution {
  counts: Record<string, number>;
  imbalanced: boolean;
}

export interface DataProfile {
  sampled: boolean;
  sample_rows: number;
  columns: ColumnProfile[];
  top_correlations: CorrelationEdge[];
  mutual_info: MutualInfoScore[];
  class_distribution: ClassDistribution | null;
}

// ── Graph Builder ──────────────────────────────────────────────────────────────

export interface GraphNode {
  id: string;
  name: string;
  importance: number;
  semantic_label: SemanticLabel | null;
}

export interface GraphEdge {
  source: string;
  target: string;
  weight: number;
  edge_type: "correlation" | "mutual_info";
}

export interface FeatureGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  multicollinearity_clusters: string[][];
}

// ── Semantic Scanner ───────────────────────────────────────────────────────────

export type SemanticLabels = Record<string, SemanticLabel>;

// ── Agentic Insights (8 sections) ─────────────────────────────────────────────

export interface DataQualityIssue {
  column: string;
  issue_type: string;
  severity: RiskSeverity;
  description: string;
  recommendation: string;
}

export interface FeatureEngineeringIdea {
  name: string;
  description: string;
  confidence: number;
  columns_involved: string[];
}

export interface LeakageWarning {
  column: string;
  reason: string;
  severity: RiskSeverity;
}

export interface ModelingRecommendation {
  model_type: string;
  rationale: string;
  preprocessing_steps: string[];
}

export interface RiskItem {
  risk_type: string;
  column: string | null;
  severity: RiskSeverity;
  description: string;
}

export interface InsightSection {
  summary: string;
  data_quality_issues: DataQualityIssue[];
  feature_engineering_ideas: FeatureEngineeringIdea[];
  leakage_warnings: LeakageWarning[];
  modeling_recommendations: ModelingRecommendation[];
  class_imbalance_notes: string[];
  outlier_notes: string[];
  missing_data_strategy: string[];
  risk_items: RiskItem[];
}

// ── Top-level Analyze Response ─────────────────────────────────────────────────

export interface AnalyzeResponse {
  file_info: FileInfo;
  profile: DataProfile | null;
  graph: FeatureGraph | null;
  semantic_labels: SemanticLabels | null;
  insights: InsightSection | null;
}

// ── Chat ───────────────────────────────────────────────────────────────────────

export interface ChatRequest {
  session_id: string;
  question: string;
  context_summary: string;
}

export interface ChatResponse {
  answer: string;
  messages_remaining: number;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

// ── Notebook Export ────────────────────────────────────────────────────────────

export interface NotebookRequest {
  session_id: string;
  summary: string;
  insights: InsightSection | null;
}

// ── Health ─────────────────────────────────────────────────────────────────────

export interface HealthResponse {
  status: string;
}

// ── Upload Form State ──────────────────────────────────────────────────────────

export interface UploadFormState {
  file: File | null;
  target_column: string;
  problem_type: ProblemType;
  domain: string;
}

export type UploadStep =
  | "idle"
  | "uploading"
  | "scanning"
  | "profiling"
  | "reasoning"
  | "done"
  | "error";
