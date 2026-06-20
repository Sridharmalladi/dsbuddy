"""Native Anthropic SDK agentic reasoning core.

Claude is the reasoning brain. Python functions are the tools it calls to
explore the already-computed dataset profile. Raw data rows are never sent
to the LLM — every tool returns pre-computed stats only.

Flow:
  1. Build AnalysisContext from profile + graph + semantic labels + MI scores.
  2. Build a text summary of the dataset (no raw rows).
  3. Run the Anthropic tool-use loop (max _MAX_TOOL_CALLS tool invocations).
  4. Parse Claude's final JSON output with Pydantic.
  5. On parse failure: retry once with Haiku (with dataset context). On second failure: raise.
"""

import json
import re
from dataclasses import dataclass, field
from typing import Any

import anthropic
from loguru import logger
from pydantic import ValidationError

from app.core.config import settings
from app.models.requests import ProblemType
from app.models.responses import (
    AgenticInsights,
    ColumnProfile,
    DataProfile,
    FeatureGraph,
    Insight,
    Recommendation,
)

_CLIENT = anthropic.Anthropic(api_key=settings.anthropic_api_key)

_MAX_TOOL_CALLS = 10
_MAX_TOKENS = 2000  # 1000 was too low; complex datasets need room for full JSON
_SMALL_ROW_THRESHOLD = 50_000
_SMALL_COL_THRESHOLD = 50

# ---------------------------------------------------------------------------
# System prompt (cached on every call)
# ---------------------------------------------------------------------------

_SYSTEM_PROMPT = """You are an expert data scientist. \
You receive a statistical profile of a dataset and use tools to investigate it deeply. \
You never see raw data rows — only pre-computed statistics.

After your investigation, respond with ONLY a JSON object matching this exact schema:
{
  "summary": "2-3 sentence overview of the dataset quality and key findings",
  "insights": [
    {
      "type": "leakage_risk|multicollinearity|imbalance|high_missingness|outliers|skew|other",
      "severity": "high|medium|low",
      "columns": ["col1"],
      "message": "specific, actionable finding"
    }
  ],
  "recommendations": [
    {
      "category": "preprocessing|feature_engineering|modeling|data_quality",
      "action": "concrete step to take",
      "columns": ["col1"],
      "rationale": "why this improves the model"
    }
  ],
  "suggested_models": ["e.g. RandomForest", "XGBoost"],
  "leakage_risk_columns": []
}
Output ONLY valid JSON — no markdown fences, no explanation."""

# ---------------------------------------------------------------------------
# Analysis context (holds pre-computed stats; passed to all tool handlers)
# ---------------------------------------------------------------------------

@dataclass
class AnalysisContext:
    """Immutable view of dataset stats made available to tool handlers."""

    col_profiles: dict[str, ColumnProfile]
    target_column: str
    target_corr: dict[str, float]        # feature -> Pearson corr with target
    mutual_info: dict[str, float]        # feature -> MI score with target
    graph: FeatureGraph
    semantic_labels: dict[str, str]
    problem_type: ProblemType
    sample_rows: int


def _build_context(
    profile: DataProfile,
    graph: FeatureGraph,
    semantic_labels: dict[str, str],
    target_column: str,
    problem_type: ProblemType,
) -> AnalysisContext:
    """Assemble the AnalysisContext from already-computed service outputs."""
    col_profiles = {cp.name: cp for cp in profile.columns}
    target_corr = {e.column: e.correlation for e in profile.top_correlations}
    mutual_info = {m.column: m.score for m in profile.mutual_info}
    return AnalysisContext(
        col_profiles=col_profiles,
        target_column=target_column,
        target_corr=target_corr,
        mutual_info=mutual_info,
        graph=graph,
        semantic_labels=semantic_labels,
        problem_type=problem_type,
        sample_rows=profile.sample_rows,
    )


# ---------------------------------------------------------------------------
# Dataset summary sent as the user prompt (no raw rows)
# ---------------------------------------------------------------------------

def _build_dataset_summary(
    ctx: AnalysisContext,
    target_column: str,
    problem_type: ProblemType,
) -> str:
    """Produce a text summary of the dataset profile — no raw data."""
    lines: list[str] = [
        f"Dataset: {ctx.sample_rows} rows, {len(ctx.col_profiles)} columns",
        f"Target column: '{target_column}'  Problem type: {problem_type.value}",
        "",
        "Column profiles:",
    ]
    for col, cp in ctx.col_profiles.items():
        label = ctx.semantic_labels.get(col, "unknown")
        if cp.mean is not None:
            lines.append(
                f"  {col} [{cp.dtype}] label={label} "
                f"missing={cp.missing_pct:.1f}% mean={cp.mean:.3g} "
                f"std={cp.std:.3g} skew={cp.skew:.2f} outliers={cp.outlier_count}"
            )
        else:
            unique = len(cp.top_values) if cp.top_values else "?"
            lines.append(
                f"  {col} [{cp.dtype}] label={label} "
                f"missing={cp.missing_pct:.1f}% unique≈{unique}"
            )

    if ctx.target_corr:
        lines += ["", "Top Pearson correlations with target:"]
        for col, corr in sorted(ctx.target_corr.items(), key=lambda x: abs(x[1]), reverse=True)[:10]:
            lines.append(f"  {col}: {corr:.4f}")

    if ctx.mutual_info:
        lines += ["", "Mutual information scores (higher = more predictive of target):"]
        top_mi = sorted(ctx.mutual_info.items(), key=lambda x: x[1], reverse=True)[:10]
        for col, score in top_mi:
            lines.append(f"  {col}: {score:.4f}")

    if ctx.graph.multicollinearity_clusters:
        lines += ["", "Multicollinearity clusters:"]
        for cl in ctx.graph.multicollinearity_clusters:
            lines.append(f"  {cl.columns}  max_corr={cl.max_correlation:.4f}")

    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Tool definitions (Anthropic schema format)
# ---------------------------------------------------------------------------

_TOOL_DEFINITIONS: list[dict[str, Any]] = [
    {
        "name": "get_column_stats",
        "description": "Get dtype, missingness, mean, std, skew, and outlier count for a column.",
        "input_schema": {
            "type": "object",
            "properties": {"column_name": {"type": "string"}},
            "required": ["column_name"],
        },
    },
    {
        "name": "get_correlation",
        "description": "Get the Pearson correlation between two columns (from pre-computed graph).",
        "input_schema": {
            "type": "object",
            "properties": {
                "col_a": {"type": "string"},
                "col_b": {"type": "string"},
            },
            "required": ["col_a", "col_b"],
        },
    },
    {
        "name": "get_mutual_info_scores",
        "description": (
            "Get mutual information scores ranking features by predictive power for the target. "
            "Higher score means the feature carries more information about the target. "
            "Unlike Pearson correlation, MI captures non-linear relationships."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "top_n": {
                    "type": "integer",
                    "description": "Number of top features to return (1-50, default 10)",
                }
            },
            "required": [],
        },
    },
    {
        "name": "check_leakage",
        "description": "Assess whether a column may be a data leakage risk relative to the target.",
        "input_schema": {
            "type": "object",
            "properties": {"column_name": {"type": "string"}},
            "required": ["column_name"],
        },
    },
    {
        "name": "get_distribution",
        "description": "Get distribution info: numeric summary or categorical value counts.",
        "input_schema": {
            "type": "object",
            "properties": {"column_name": {"type": "string"}},
            "required": ["column_name"],
        },
    },
    {
        "name": "check_outliers",
        "description": "Get IQR-based outlier count and severity for a numeric column.",
        "input_schema": {
            "type": "object",
            "properties": {"column_name": {"type": "string"}},
            "required": ["column_name"],
        },
    },
    {
        "name": "check_missingness_pattern",
        "description": "Get the missing-value percentage and imputation recommendation for a column.",
        "input_schema": {
            "type": "object",
            "properties": {"column_name": {"type": "string"}},
            "required": ["column_name"],
        },
    },
    {
        "name": "validate_data_types",
        "description": "Check whether a column's dtype matches its semantic label.",
        "input_schema": {
            "type": "object",
            "properties": {"column_name": {"type": "string"}},
            "required": ["column_name"],
        },
    },
    {
        "name": "propose_interaction",
        "description": "Assess whether two columns should be combined as an interaction feature.",
        "input_schema": {
            "type": "object",
            "properties": {
                "col_a": {"type": "string"},
                "col_b": {"type": "string"},
            },
            "required": ["col_a", "col_b"],
        },
    },
]

# ---------------------------------------------------------------------------
# Tool handlers (operate on AnalysisContext only — no DataFrame)
# ---------------------------------------------------------------------------

def _handle_get_column_stats(args: dict[str, Any], ctx: AnalysisContext) -> dict[str, Any]:
    col = args.get("column_name", "")
    if col not in ctx.col_profiles:
        return {"error": f"Column '{col}' not found.", "available": list(ctx.col_profiles.keys())}
    p = ctx.col_profiles[col]
    return {
        "column": col,
        "dtype": p.dtype,
        "semantic_label": ctx.semantic_labels.get(col, "unknown"),
        "missing_pct": p.missing_pct,
        "mean": p.mean,
        "std": p.std,
        "skew": p.skew,
        "outlier_count": p.outlier_count,
    }


def _handle_get_correlation(args: dict[str, Any], ctx: AnalysisContext) -> dict[str, Any]:
    col_a, col_b = args.get("col_a", ""), args.get("col_b", "")
    for edge in ctx.graph.edges:
        if {edge.source, edge.target} == {col_a, col_b}:
            return {"col_a": col_a, "col_b": col_b, "correlation": edge.weight}
    # Fall back to target-correlation lookup
    if col_b == ctx.target_column and col_a in ctx.target_corr:
        return {"col_a": col_a, "col_b": col_b, "correlation": ctx.target_corr[col_a]}
    if col_a == ctx.target_column and col_b in ctx.target_corr:
        return {"col_a": col_a, "col_b": col_b, "correlation": ctx.target_corr[col_b]}
    return {"col_a": col_a, "col_b": col_b, "correlation": None,
            "note": "Below 0.3 threshold or columns not numeric."}


def _handle_get_mutual_info_scores(args: dict[str, Any], ctx: AnalysisContext) -> dict[str, Any]:
    top_n = max(1, min(50, int(args.get("top_n", 10))))
    if not ctx.mutual_info:
        return {"note": "No MI scores available (non-numeric target or insufficient data after null removal)."}
    ranked = sorted(ctx.mutual_info.items(), key=lambda x: x[1], reverse=True)[:top_n]
    return {
        "mutual_info_scores": [{"column": col, "score": round(s, 6)} for col, s in ranked],
        "note": "Scores are relative; 0 means no information gain over the marginal distribution.",
    }


def _name_tokens_overlap(col: str, target: str) -> bool:
    """True if col and target share a meaningful word token (>=4 chars, underscore-split).

    Avoids false positives from short generic tokens like 'id', 'is', 'age'.
    """
    col_tokens = {t for t in re.split(r"[_\s]+", col.lower()) if len(t) >= 4}
    target_tokens = {t for t in re.split(r"[_\s]+", target.lower()) if len(t) >= 4}
    return bool(col_tokens & target_tokens)


def _handle_check_leakage(args: dict[str, Any], ctx: AnalysisContext) -> dict[str, Any]:
    col = args.get("column_name", "")
    if col not in ctx.col_profiles:
        return {"error": f"Column '{col}' not found."}
    risks: list[str] = []

    corr = ctx.target_corr.get(col)
    if corr is not None and abs(corr) > 0.95:
        risks.append(f"Pearson correlation with target is {corr:.3f} — suspiciously high.")

    mi = ctx.mutual_info.get(col)
    if mi is not None and ctx.mutual_info:
        max_mi = max(ctx.mutual_info.values())
        if max_mi > 0 and mi / max_mi > 0.9:
            risks.append(
                f"Mutual information score {mi:.4f} is >90% of the dataset maximum — "
                "may encode the target directly."
            )

    if _name_tokens_overlap(col, ctx.target_column):
        risks.append("Column name shares a meaningful word with the target name.")

    # Labels the scanner actually returns that can indicate a derived/post-event column
    label = ctx.semantic_labels.get(col, "unknown")
    if label == "score" and col != ctx.target_column:
        risks.append(f"Semantic label '{label}' suggests a derived metric that may encode the target.")
    if label == "identifier":
        risks.append("ID columns often spuriously correlate with the target via data ordering.")

    return {
        "column": col,
        "leakage_risk": bool(risks),
        "risk_factors": risks,
        "severity": "high" if len(risks) >= 2 else ("medium" if risks else "low"),
    }


def _handle_get_distribution(args: dict[str, Any], ctx: AnalysisContext) -> dict[str, Any]:
    col = args.get("column_name", "")
    if col not in ctx.col_profiles:
        return {"error": f"Column '{col}' not found."}
    p = ctx.col_profiles[col]
    if p.mean is not None:
        return {
            "column": col, "type": "numeric",
            "mean": p.mean, "std": p.std, "skew": p.skew,
            "outlier_count": p.outlier_count,
            "highly_skewed": abs(p.skew or 0) > 1.0,
        }
    return {
        "column": col, "type": "categorical",
        "top_values": p.top_values,
        "approx_unique": len(p.top_values) if p.top_values else None,
    }


def _handle_check_outliers(args: dict[str, Any], ctx: AnalysisContext) -> dict[str, Any]:
    col = args.get("column_name", "")
    if col not in ctx.col_profiles:
        return {"error": f"Column '{col}' not found."}
    p = ctx.col_profiles[col]
    if p.outlier_count is None:
        return {"column": col, "applicable": False, "note": "Non-numeric column."}
    pct = (p.outlier_count / ctx.sample_rows * 100) if ctx.sample_rows else 0
    return {
        "column": col,
        "outlier_count": p.outlier_count,
        "outlier_pct": round(pct, 2),
        "severity": "high" if pct > 5 else ("medium" if pct > 1 else "low"),
    }


def _handle_check_missingness_pattern(args: dict[str, Any], ctx: AnalysisContext) -> dict[str, Any]:
    col = args.get("column_name", "")
    if col not in ctx.col_profiles:
        return {"error": f"Column '{col}' not found."}
    p = ctx.col_profiles[col]
    if p.missing_pct > 50:
        rec = "Consider dropping — majority of values are missing."
    elif p.missing_pct > 5:
        rec = "Impute with median (numeric) or mode (categorical)."
    else:
        rec = "No action needed."
    return {
        "column": col,
        "missing_pct": p.missing_pct,
        "severity": "high" if p.missing_pct > 20 else ("medium" if p.missing_pct > 5 else "low"),
        "recommendation": rec,
    }


def _handle_validate_data_types(args: dict[str, Any], ctx: AnalysisContext) -> dict[str, Any]:
    col = args.get("column_name", "")
    if col not in ctx.col_profiles:
        return {"error": f"Column '{col}' not found."}
    p = ctx.col_profiles[col]
    label = ctx.semantic_labels.get(col, "unknown")
    dtype_lower = p.dtype.lower()
    issues: list[str] = []
    if label == "date" and "string" in dtype_lower:
        issues.append("Date stored as string — parse to datetime.")
    if label == "identifier" and "float" in dtype_lower:
        issues.append("ID stored as float — cast to int or string.")
    if label == "boolean" and p.mean is not None and not (0 <= (p.mean or 0) <= 1):
        issues.append("Boolean column has values outside [0, 1].")
    return {"column": col, "dtype": p.dtype, "semantic_label": label,
            "issues": issues, "has_issues": bool(issues)}


def _handle_propose_interaction(args: dict[str, Any], ctx: AnalysisContext) -> dict[str, Any]:
    col_a, col_b = args.get("col_a", ""), args.get("col_b", "")
    for c in (col_a, col_b):
        if c not in ctx.col_profiles:
            return {"error": f"Column '{c}' not found."}
    label_a = ctx.semantic_labels.get(col_a, "unknown")
    label_b = ctx.semantic_labels.get(col_b, "unknown")
    corr: float | None = None
    for edge in ctx.graph.edges:
        if {edge.source, edge.target} == {col_a, col_b}:
            corr = edge.weight
            break

    both_numeric = (
        ctx.col_profiles[col_a].mean is not None
        and ctx.col_profiles[col_b].mean is not None
    )
    mi_a = ctx.mutual_info.get(col_a, 0.0)
    mi_b = ctx.mutual_info.get(col_b, 0.0)

    suggestions: list[str] = []
    if both_numeric:
        if corr is not None and abs(corr) < 0.3:
            suggestions.append(
                "Low linear correlation — a product or ratio term may capture non-linear interaction."
            )
        if corr is not None and abs(corr) > 0.7:
            suggestions.append(
                "High correlation — consider a ratio instead of using both independently to reduce multicollinearity."
            )
        if mi_a > 0 and mi_b > 0 and (corr is None or abs(corr) < 0.5):
            suggestions.append(
                f"Both columns have MI scores ({mi_a:.3f}, {mi_b:.3f}) — "
                "combining them may yield additive predictive power."
            )
        monetary_labels = {"monetary_amount", "percentage", "score"}
        if label_a in monetary_labels and label_b == "age":
            suggestions.append("Consider per-unit normalisation (monetary / age).")
        if label_a == "age" and label_b in monetary_labels:
            suggestions.append("Consider per-unit normalisation (monetary / age).")
        if label_a == "geographic" or label_b == "geographic":
            suggestions.append("Geographic features often interact with time or demographic columns.")

    if not suggestions:
        suggestions.append(
            "No strong interaction signal detected — evaluate domain knowledge before engineering."
        )

    return {
        "col_a": col_a, "col_b": col_b, "correlation": corr,
        "labels": {"col_a": label_a, "col_b": label_b},
        "both_numeric": both_numeric,
        "mi_scores": {"col_a": mi_a, "col_b": mi_b},
        "suggestions": suggestions,
    }


_HANDLERS = {
    "get_column_stats": _handle_get_column_stats,
    "get_correlation": _handle_get_correlation,
    "get_mutual_info_scores": _handle_get_mutual_info_scores,
    "check_leakage": _handle_check_leakage,
    "get_distribution": _handle_get_distribution,
    "check_outliers": _handle_check_outliers,
    "check_missingness_pattern": _handle_check_missingness_pattern,
    "validate_data_types": _handle_validate_data_types,
    "propose_interaction": _handle_propose_interaction,
}


def _dispatch_tool(name: str, args: dict[str, Any], ctx: AnalysisContext) -> dict[str, Any]:
    handler = _HANDLERS.get(name)
    if handler is None:
        return {"error": f"Unknown tool '{name}'."}
    return handler(args, ctx)


# ---------------------------------------------------------------------------
# Model selection
# ---------------------------------------------------------------------------

def _select_model(profile: DataProfile) -> str:
    """Use Sonnet for large/complex datasets; Haiku for everything else."""
    if profile.sample_rows > _SMALL_ROW_THRESHOLD or len(profile.columns) > _SMALL_COL_THRESHOLD:
        logger.info("Selecting Sonnet (complex dataset)", rows=profile.sample_rows, cols=len(profile.columns))
        return settings.llm_reason
    logger.info("Selecting Haiku (small dataset)", rows=profile.sample_rows, cols=len(profile.columns))
    return settings.llm_class


# ---------------------------------------------------------------------------
# Tool-use loop
# ---------------------------------------------------------------------------

def _run_tool_loop(
    model: str,
    dataset_summary: str,
    ctx: AnalysisContext,
) -> str:
    """Run the Anthropic tool-use loop and return Claude's final text response."""
    system = [{"type": "text", "text": _SYSTEM_PROMPT, "cache_control": {"type": "ephemeral"}}]
    messages: list[dict[str, Any]] = [
        {
            "role": "user",
            "content": [
                {
                    "type": "text",
                    "text": dataset_summary,
                    "cache_control": {"type": "ephemeral"},
                }
            ],
        }
    ]
    tool_call_count = 0

    while True:
        logger.debug("LLM call", model=model, tool_calls_so_far=tool_call_count)
        response = _CLIENT.messages.create(
            model=model,
            max_tokens=_MAX_TOKENS,
            temperature=0,
            system=system,  # type: ignore[arg-type]
            tools=_TOOL_DEFINITIONS,  # type: ignore[arg-type]
            messages=messages,  # type: ignore[arg-type]
        )
        logger.debug("LLM response", stop_reason=response.stop_reason)

        messages.append({"role": "assistant", "content": response.content})

        if response.stop_reason == "end_turn":
            for block in reversed(response.content):
                if hasattr(block, "text"):
                    return block.text
            return ""

        if response.stop_reason != "tool_use":
            reason = response.stop_reason
            logger.warning("Unexpected stop reason from model", reason=reason)
            raise ValueError(
                f"Model returned unexpected stop_reason '{reason}' — "
                "cannot extract a final JSON response."
            )

        # Process all tool_use blocks in this response
        tool_results: list[dict[str, Any]] = []
        for block in response.content:
            if block.type != "tool_use":
                continue
            if tool_call_count >= _MAX_TOOL_CALLS:
                logger.warning("Tool call limit reached, stopping tool use")
                tool_results.append({
                    "type": "tool_result",
                    "tool_use_id": block.id,
                    "content": json.dumps({"error": "Tool call limit reached."}),
                })
                continue
            logger.debug("Executing tool", tool=block.name, args=block.input)
            result = _dispatch_tool(block.name, dict(block.input), ctx)
            logger.debug("Tool result", tool=block.name, result=result)
            tool_results.append({
                "type": "tool_result",
                "tool_use_id": block.id,
                "content": json.dumps(result),
            })
            tool_call_count += 1

        messages.append({"role": "user", "content": tool_results})

        if tool_call_count >= _MAX_TOOL_CALLS:
            logger.info("Forcing final answer after tool limit")
            final = _CLIENT.messages.create(
                model=model,
                max_tokens=_MAX_TOKENS,
                temperature=0,
                system=system,  # type: ignore[arg-type]
                messages=messages,  # type: ignore[arg-type]
            )
            for block in final.content:
                if hasattr(block, "text"):
                    return block.text
            return ""

    return ""


# ---------------------------------------------------------------------------
# JSON parsing + retry
# ---------------------------------------------------------------------------

def _parse_insights(raw: str) -> AgenticInsights:
    """Parse Claude's JSON output into AgenticInsights. Raises ValueError on failure."""
    text = raw.strip()
    if text.startswith("```"):
        text = text.split("```")[1]
        if text.startswith("json"):
            text = text[4:]
        text = text.strip()
    try:
        data = json.loads(text)
        return AgenticInsights(**data)
    except (json.JSONDecodeError, ValidationError, TypeError) as exc:
        raise ValueError(f"Parse failed: {exc}") from exc


def _retry_with_haiku(raw: str, dataset_summary: str) -> AgenticInsights:
    """Ask Haiku to repair a malformed JSON response.

    The dataset summary is included so Haiku can fill in genuinely missing
    content rather than hallucinating — it has the same facts Claude had.
    Raises ValueError on failure.
    """
    logger.warning("Retrying JSON parse with Haiku")
    if not raw or len(raw) < 10:
        raise ValueError("Raw response is empty or too short to repair.")

    schema_hint = (
        '{"summary":"...","insights":[{"type":"...","severity":"high|medium|low",'
        '"columns":[],"message":"..."}],"recommendations":[{"category":"...",'
        '"action":"...","columns":[],"rationale":"..."}],'
        '"suggested_models":[],"leakage_risk_columns":[]}'
    )
    repair_prompt = (
        f"Dataset context (for reference):\n{dataset_summary}\n\n"
        f"The following JSON is malformed or incomplete. "
        f"Fix it to exactly match this schema:\n{schema_hint}\n\n"
        f"Broken JSON:\n{raw}\n\nOutput ONLY valid JSON."
    )
    response = _CLIENT.messages.create(
        model=settings.llm_class,
        max_tokens=_MAX_TOKENS,
        temperature=0,
        messages=[{"role": "user", "content": repair_prompt}],
    )
    repaired = response.content[0].text if response.content else ""
    return _parse_insights(repaired)


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------

def reason(
    profile: DataProfile,
    graph: FeatureGraph,
    semantic_labels: dict[str, str],
    target_column: str,
    problem_type: ProblemType,
) -> AgenticInsights:
    """Run the full agentic reasoning pipeline and return structured insights.

    Raises ValueError if JSON parsing fails even after one Haiku retry.
    """
    logger.info("Agentic reasoning started", target=target_column, problem_type=problem_type.value)

    ctx = _build_context(profile, graph, semantic_labels, target_column, problem_type)
    model = _select_model(profile)
    summary = _build_dataset_summary(ctx, target_column, problem_type)

    try:
        raw = _run_tool_loop(model, summary, ctx)
        logger.debug("Raw LLM output", raw=raw[:500])
    except anthropic.APIStatusError as exc:
        logger.error("API error in reasoning loop", status=exc.status_code, error=str(exc))
        raise
    except anthropic.APIConnectionError as exc:
        logger.error("Connection error in reasoning loop", error=str(exc))
        raise

    try:
        insights = _parse_insights(raw)
    except ValueError:
        try:
            insights = _retry_with_haiku(raw, summary)
        except ValueError as exc:
            logger.error("JSON parse failed after retry", error=str(exc))
            raise

    logger.info("Agentic reasoning complete", insights_count=len(insights.insights))
    return insights
