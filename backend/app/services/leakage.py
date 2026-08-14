"""Deterministic target-leakage detection — computed, never LLM-guessed.

Three independent checks:
1. Near-perfect correlation with the target (reuses the profiler's already-
   computed Pearson correlations — no recomputation).
2. Near-perfect single-feature predictive power — fit one column alone
   against the target on a held-out split; if it basically solves the
   problem by itself, that's leakage, not a good feature.
3. Identifier-like cardinality — a column that's almost a per-row id has no
   business being predictive of anything.

Runs before the LLM call so app/services/llm_client.py explains computed
signals instead of inventing its own from a text summary.
"""

import numpy as np
import polars as pl
from loguru import logger
from sklearn.linear_model import LinearRegression, LogisticRegression
from sklearn.metrics import r2_score, roc_auc_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import OrdinalEncoder

from app.core.dtypes import NUMERIC_DTYPES as _NUMERIC_DTYPES
from app.models.requests import ProblemType
from app.models.responses import CorrelationEdge, LeakageEvidence

_CORR_THRESHOLD = 0.97
_SINGLE_FEATURE_AUC_THRESHOLD = 0.97
_SINGLE_FEATURE_R2_THRESHOLD = 0.97
_IDENTIFIER_UNIQUENESS_THRESHOLD = 0.98
_MIN_ROWS = 30


def detect(
    df: pl.DataFrame,
    target_column: str,
    problem_type: ProblemType,
    top_correlations: list[CorrelationEdge],
) -> list[LeakageEvidence]:
    """Never raises — leakage detection is enrichment, not a hard requirement."""
    try:
        return _detect(df, target_column, problem_type, top_correlations)
    except Exception as exc:
        logger.error("Leakage detection failed", error=str(exc))
        return []


def _detect(
    df: pl.DataFrame,
    target_column: str,
    problem_type: ProblemType,
    top_correlations: list[CorrelationEdge],
) -> list[LeakageEvidence]:
    if df.height < _MIN_ROWS:
        return []

    findings: dict[str, LeakageEvidence] = {}

    # 1. Near-perfect correlation with target
    for edge in top_correlations:
        if abs(edge.correlation) >= _CORR_THRESHOLD:
            findings[edge.column] = LeakageEvidence(
                column=edge.column,
                reason="near_perfect_correlation",
                evidence=round(abs(edge.correlation), 4),
                detail=f"Correlates {abs(edge.correlation):.3f} with the target — essentially a copy of it.",
            )

    # 2. Identifier-like cardinality
    for col in df.columns:
        if col == target_column or col in findings:
            continue
        n_unique = df[col].n_unique()
        ratio = n_unique / df.height if df.height else 0.0
        if ratio >= _IDENTIFIER_UNIQUENESS_THRESHOLD and n_unique > 1:
            findings[col] = LeakageEvidence(
                column=col,
                reason="identifier_like_cardinality",
                evidence=round(ratio, 4),
                detail=f"{ratio:.0%} of values are unique — looks like an ID, not a real signal.",
            )

    # 3. Single-feature predictive power (numeric columns not already flagged)
    candidates = [
        c for c in df.columns
        if c != target_column and c not in findings and df[c].dtype in _NUMERIC_DTYPES
    ]
    for col in candidates:
        finding = _single_feature_check(df, col, target_column, problem_type)
        if finding is not None:
            findings[col] = finding

    return sorted(findings.values(), key=lambda f: f.evidence, reverse=True)


def _single_feature_check(
    df: pl.DataFrame,
    col: str,
    target_column: str,
    problem_type: ProblemType,
) -> LeakageEvidence | None:
    is_classification = problem_type in (ProblemType.classification, ProblemType.clustering)

    pair = df.select([col, target_column]).drop_nulls()
    if len(pair) < _MIN_ROWS:
        return None

    x = pair[col].cast(pl.Float64).to_numpy().reshape(-1, 1)
    if np.unique(x).size < 2:
        return None

    try:
        if is_classification:
            if pair[target_column].n_unique() != 2:
                return None  # binary-only — keeps this check cheap and unambiguous
            y = OrdinalEncoder().fit_transform(
                pair[target_column].cast(pl.Utf8).to_numpy().reshape(-1, 1)
            ).ravel()
            x_train, x_test, y_train, y_test = train_test_split(
                x, y, test_size=0.3, random_state=42, stratify=y
            )
            clf = LogisticRegression(max_iter=300)
            clf.fit(x_train, y_train)
            score = roc_auc_score(y_test, clf.predict_proba(x_test)[:, 1])
            threshold = _SINGLE_FEATURE_AUC_THRESHOLD
            label = "single-feature AUC"
        else:
            if pair[target_column].dtype not in _NUMERIC_DTYPES:
                return None
            y = pair[target_column].cast(pl.Float64).to_numpy()
            x_train, x_test, y_train, y_test = train_test_split(x, y, test_size=0.3, random_state=42)
            reg = LinearRegression()
            reg.fit(x_train, y_train)
            score = r2_score(y_test, reg.predict(x_test))
            threshold = _SINGLE_FEATURE_R2_THRESHOLD
            label = "single-feature R²"
    except Exception:
        return None

    if score >= threshold:
        return LeakageEvidence(
            column=col,
            reason="near_perfect_single_feature_score",
            evidence=round(float(score), 4),
            detail=f"Predicts the target alone with {label} {score:.3f} — suspiciously strong for one column.",
        )
    return None