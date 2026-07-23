"""Sklearn model training — cross-validated scores, leak-free pipeline.

All preprocessing (imputation + encoding) is wrapped in sklearn Pipeline so it
is fitted only on the training fold during cross-validation — preventing
the leakage that inflates scores when imputing on the full dataset first.

Fixes applied vs original:
- Data leakage: imputer/encoder now inside Pipeline (fix #1)
- StratifiedKFold for classification, KFold for regression (fix #3)
- F1 macro added alongside F1 weighted (fix #5)
- Problem type taken from caller — no duplicate detection here (fix #6)
- OneHotEncoder for low-cardinality categoricals (fix #9)
- Min 20 rows guard before CV (fix #8)
- RMSE sign handled cleanly (fix #10)
"""

import math
import time
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeout

import numpy as np
import polars as pl
from loguru import logger
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import (
    GradientBoostingClassifier,
    GradientBoostingRegressor,
    RandomForestClassifier,
    RandomForestRegressor,
)
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.model_selection import KFold, StratifiedKFold, cross_validate
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import FunctionTransformer, OneHotEncoder, OrdinalEncoder

from app.core.dtypes import NUMERIC_DTYPES as _NUMERIC_DTYPES
from app.models.requests import ProblemType
from app.models.responses import ModelFitResult

_MAX_ROWS = 10_000
_CV_FOLDS = 3
_TIMEOUT_SECONDS = 12
_MIN_ROWS = 20
_OHE_THRESHOLD = 10  # unique values below this → OneHotEncoder; otherwise OrdinalEncoder


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------

def train(
    df: pl.DataFrame,
    target_column: str,
    problem_type: ProblemType,
) -> list[ModelFitResult]:
    """Train 3 models and return cross-validated scores.

    problem_type must already be resolved (not ProblemType.unknown) by the
    caller; the trainer uses it directly without re-detecting.

    Never raises — callers treat model_scores as optional enrichment.
    """
    try:
        return _train(df, target_column, problem_type)
    except Exception as exc:
        logger.error("Model training outer error", error=str(exc))
        return []


# ---------------------------------------------------------------------------
# Internal pipeline
# ---------------------------------------------------------------------------

def _train(df: pl.DataFrame, target: str, problem_type: ProblemType) -> list[ModelFitResult]:
    if df.height > _MAX_ROWS:
        df = df.sample(n=_MAX_ROWS, seed=42)

    feature_cols = [c for c in df.columns if c != target]
    if not feature_cols:
        return []

    numeric_cols = [c for c in feature_cols if df[c].dtype in _NUMERIC_DTYPES]
    categorical_cols = [c for c in feature_cols if c not in numeric_cols]
    low_card_cats = [c for c in categorical_cols if df[c].n_unique() < _OHE_THRESHOLD]
    high_card_cats = [c for c in categorical_cols if c not in low_card_cats]

    X, col_indices = _build_X(df, numeric_cols, low_card_cats, high_card_cats)
    if X is None or X.shape[1] == 0:
        return []

    y, y_is_float = _build_y(df, target)

    # Drop rows with NaN target (only possible for numeric targets)
    if y_is_float:
        valid = ~np.isnan(y.astype(np.float64))
        X, y = X[valid], y[valid]

    if len(y) < _MIN_ROWS:
        logger.warning("Too few rows for meaningful CV", rows=len(y))
        return []

    preprocessor = _build_preprocessor(col_indices)
    is_classification = problem_type in (ProblemType.classification, ProblemType.clustering)

    if is_classification:
        y = y.astype(np.int64)
        n_classes = len(np.unique(y))
        models = [
            ("Logistic Regression", LogisticRegression(max_iter=300, random_state=42)),
            ("Random Forest", RandomForestClassifier(n_estimators=100, random_state=42, n_jobs=-1)),
            ("Gradient Boosting", GradientBoostingClassifier(n_estimators=100, random_state=42)),
        ]
        cv = StratifiedKFold(n_splits=_CV_FOLDS, shuffle=True, random_state=42)
        scoring = {"accuracy": "accuracy", "f1_weighted": "f1_weighted", "f1_macro": "f1_macro"}
        if n_classes == 2:
            scoring["auc"] = "roc_auc"
    else:
        y = y.astype(np.float64)
        models = [
            ("Ridge Regression", Ridge()),
            ("Random Forest", RandomForestRegressor(n_estimators=100, random_state=42, n_jobs=-1)),
            ("Gradient Boosting", GradientBoostingRegressor(n_estimators=100, random_state=42)),
        ]
        cv = KFold(n_splits=_CV_FOLDS, shuffle=True, random_state=42)
        scoring = {"r2": "r2", "rmse": "neg_root_mean_squared_error"}

    # All 3 models submitted to one shared pool and cross-validated concurrently —
    # sklearn/numpy release the GIL during the heavy CV loop, so this genuinely
    # overlaps on multi-core machines instead of running one model at a time.
    results = []
    with ThreadPoolExecutor(max_workers=len(models)) as ex:
        pending = []
        for name, estimator in models:
            pipe = Pipeline([("pre", preprocessor), ("model", estimator)])
            t0 = time.perf_counter()
            future = ex.submit(_cv_metrics, pipe, X, y, scoring, cv)
            pending.append((name, future, t0))

        for name, future, t0 in pending:
            result = _collect_result(name, future, t0)
            results.append(result)
            logger.info("Model scored", name=name, metrics=result.metrics, error=result.error)

    return results


# ---------------------------------------------------------------------------
# Feature matrix construction
# ---------------------------------------------------------------------------

def _build_X(
    df: pl.DataFrame,
    numeric_cols: list[str],
    low_card_cats: list[str],
    high_card_cats: list[str],
) -> tuple[np.ndarray | None, dict[str, list[int]]]:
    """Build X as an object ndarray with NaN/None intact for sklearn imputers.

    Returns (X, col_indices) where col_indices maps group → column index list.
    Imputation is intentionally NOT done here; it happens inside the Pipeline.
    """
    parts: list[np.ndarray] = []
    col_indices: dict[str, list[int]] = {"numeric": [], "low_card": [], "high_card": []}
    idx = 0

    for col in numeric_cols:
        arr = df[col].cast(pl.Float64).to_numpy(allow_copy=True).reshape(-1, 1).astype(object)
        null_mask = df[col].is_null().to_numpy()
        arr[null_mask, 0] = np.nan
        parts.append(arr)
        col_indices["numeric"].append(idx)
        idx += 1

    for col in low_card_cats:
        arr = _cat_column(df, col)
        parts.append(arr)
        col_indices["low_card"].append(idx)
        idx += 1

    for col in high_card_cats:
        arr = _cat_column(df, col)
        parts.append(arr)
        col_indices["high_card"].append(idx)
        idx += 1

    if not parts:
        return None, col_indices

    return np.concatenate(parts, axis=1), col_indices


def _cat_column(df: pl.DataFrame, col: str) -> np.ndarray:
    """Return (n, 1) object array of strings with None for nulls."""
    series = df[col].cast(pl.Utf8)
    arr = series.to_numpy(allow_copy=True).astype(object).reshape(-1, 1)
    arr[series.is_null().to_numpy(), 0] = None
    return arr


def _build_y(df: pl.DataFrame, target: str) -> tuple[np.ndarray, bool]:
    """Build target vector. Returns (array, is_float).

    Numeric targets → float64 with np.nan for nulls.
    Categorical targets → int64 via OrdinalEncoder (no nulls possible).
    """
    series = df[target]
    if series.dtype in _NUMERIC_DTYPES:
        arr = series.cast(pl.Float64).to_numpy(allow_copy=True).astype(np.float64)
        arr[series.is_null().to_numpy()] = np.nan
        return arr, True
    else:
        str_arr = series.cast(pl.Utf8).fill_null("__missing__").to_numpy(allow_copy=True)
        enc = OrdinalEncoder()
        return enc.fit_transform(str_arr.reshape(-1, 1)).ravel().astype(np.int64), False


# ---------------------------------------------------------------------------
# Preprocessor (goes inside Pipeline — fitted per fold, not on full data)
# ---------------------------------------------------------------------------

def _build_preprocessor(col_indices: dict[str, list[int]]) -> ColumnTransformer:
    """Build ColumnTransformer for imputation + encoding.

    Must be placed inside sklearn.pipeline.Pipeline before cross_validate
    so it is fitted only on training folds — preventing data leakage.
    """
    transformers = []

    if col_indices["numeric"]:
        # Cast object→float64 first so SimpleImputer can compute the median
        transformers.append((
            "num",
            Pipeline([
                ("to_float", FunctionTransformer(lambda X: X.astype(np.float64))),
                ("impute", SimpleImputer(strategy="median")),
            ]),
            col_indices["numeric"],
        ))

    if col_indices["low_card"]:
        # OneHotEncoder: treats each category as independent (no false ordinality)
        transformers.append((
            "cat_ohe",
            Pipeline([
                ("impute", SimpleImputer(strategy="most_frequent")),
                ("encode", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
            ]),
            col_indices["low_card"],
        ))

    if col_indices["high_card"]:
        # OrdinalEncoder only for high-cardinality (OHE would explode feature count)
        transformers.append((
            "cat_ord",
            Pipeline([
                ("impute", SimpleImputer(strategy="most_frequent")),
                ("encode", OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1)),
            ]),
            col_indices["high_card"],
        ))

    return ColumnTransformer(transformers=transformers, remainder="drop")


# ---------------------------------------------------------------------------
# Scoring
# ---------------------------------------------------------------------------

def _cv_metrics(
    pipeline: Pipeline,
    X: np.ndarray,
    y: np.ndarray,
    scoring: dict[str, str],
    cv,
) -> dict[str, float]:
    """Pure CV computation — runs inside a worker thread, no timing/error handling."""
    cv_results = cross_validate(pipeline, X, y, scoring=scoring, cv=cv, error_score="raise")
    metrics: dict[str, float] = {}
    for key, scorer_name in scoring.items():
        val = float(cv_results[f"test_{key}"].mean())
        if scorer_name == "neg_root_mean_squared_error":
            val = abs(val)
        metrics[key] = _safe(val)
    return metrics


def _collect_result(name: str, future, t0: float) -> ModelFitResult:
    """Await one model's future with its own timeout; never raises."""
    try:
        metrics = future.result(timeout=_TIMEOUT_SECONDS)
        return ModelFitResult(
            model_name=name,
            metrics=metrics,
            fit_time_seconds=round(time.perf_counter() - t0, 2),
        )
    except FuturesTimeout:
        return ModelFitResult(
            model_name=name, metrics={},
            fit_time_seconds=round(time.perf_counter() - t0, 2),
            error="Timed out",
        )
    except Exception as exc:
        return ModelFitResult(
            model_name=name, metrics={},
            fit_time_seconds=round(time.perf_counter() - t0, 2),
            error=str(exc)[:200],
        )


def _safe(v: float) -> float:
    return round(v, 4) if not (math.isnan(v) or math.isinf(v)) else 0.0
