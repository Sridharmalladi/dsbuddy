"""Quick sklearn model training — returns real cross-validated scores.

Caps at 10k rows, 12-second timeout per model, handles categoricals via
OrdinalEncoder so no manual preprocessing is required from callers.
"""

import math
import time
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeout

import numpy as np
import polars as pl
from loguru import logger
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import GradientBoostingClassifier, GradientBoostingRegressor, RandomForestClassifier, RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.model_selection import cross_val_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OrdinalEncoder

from app.models.requests import ProblemType
from app.models.responses import ModelFitResult

_MAX_ROWS = 10_000
_CV_FOLDS = 3
_TIMEOUT_SECONDS = 12


def train(
    df: pl.DataFrame,
    target_column: str,
    problem_type: ProblemType,
) -> list[ModelFitResult]:
    """Train 3 models and return cross-validated scores for each.

    Gracefully returns an error result for any model that times out or crashes.
    Never raises — callers can always treat model_scores as optional enrichment.
    """
    try:
        return _train(df, target_column, problem_type)
    except Exception as exc:
        logger.error("Model training outer error", error=str(exc))
        return []


def _train(df: pl.DataFrame, target: str, problem_type: ProblemType) -> list[ModelFitResult]:
    if df.height > _MAX_ROWS:
        df = df.sample(n=_MAX_ROWS, seed=42)

    feature_cols = [c for c in df.columns if c != target]
    if not feature_cols:
        return []

    numeric_cols = [c for c in feature_cols if df[c].dtype in (
        pl.Float32, pl.Float64, pl.Int8, pl.Int16, pl.Int32, pl.Int64,
        pl.UInt8, pl.UInt16, pl.UInt32, pl.UInt64,
    )]
    categorical_cols = [c for c in feature_cols if c not in numeric_cols]

    pdf = df.to_pandas()
    X = pdf[feature_cols]
    y = pdf[target]

    is_classification = problem_type in (ProblemType.classification, ProblemType.unknown)
    if problem_type == ProblemType.unknown:
        n_unique = y.nunique()
        is_classification = not np.issubdtype(y.dtype, np.number) or n_unique <= 20

    transformers = []
    if numeric_cols:
        transformers.append(("num", SimpleImputer(strategy="median"), numeric_cols))
    if categorical_cols:
        transformers.append(("cat", Pipeline([
            ("imp", SimpleImputer(strategy="most_frequent")),
            ("enc", OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1)),
        ]), categorical_cols))

    if not transformers:
        return []

    preprocessor = ColumnTransformer(transformers, remainder="drop")

    if is_classification:
        models = [
            ("Logistic Regression", LogisticRegression(max_iter=300, random_state=42)),
            ("Random Forest", RandomForestClassifier(n_estimators=100, random_state=42, n_jobs=-1)),
            ("Gradient Boosting", GradientBoostingClassifier(n_estimators=100, random_state=42)),
        ]
        n_classes = y.nunique()
        primary_scoring = "accuracy"
        secondary_scoring = "f1_weighted"
        auc_scoring = "roc_auc" if n_classes == 2 else None
    else:
        models = [
            ("Ridge Regression", Ridge()),
            ("Random Forest", RandomForestRegressor(n_estimators=100, random_state=42, n_jobs=-1)),
            ("Gradient Boosting", GradientBoostingRegressor(n_estimators=100, random_state=42)),
        ]
        primary_scoring = "r2"
        secondary_scoring = "neg_root_mean_squared_error"
        auc_scoring = None

    results = []
    for name, estimator in models:
        pipeline = Pipeline([("pre", preprocessor), ("model", estimator)])
        result = _score_model(name, pipeline, X, y, primary_scoring, secondary_scoring, auc_scoring)
        results.append(result)
        logger.info("Model scored", name=name, metrics=result.metrics, error=result.error)

    return results


def _score_model(
    name: str,
    pipeline: Pipeline,
    X,
    y,
    primary: str,
    secondary: str,
    auc: str | None,
) -> ModelFitResult:
    t0 = time.perf_counter()

    def run():
        metrics: dict[str, float] = {}
        scores = cross_val_score(pipeline, X, y, scoring=primary, cv=_CV_FOLDS)
        metrics[_label(primary)] = _safe(float(scores.mean()))
        scores2 = cross_val_score(pipeline, X, y, scoring=secondary, cv=_CV_FOLDS)
        metrics[_label(secondary)] = _safe(abs(float(scores2.mean())))
        if auc:
            try:
                auc_scores = cross_val_score(pipeline, X, y, scoring=auc, cv=_CV_FOLDS)
                metrics[_label(auc)] = _safe(float(auc_scores.mean()))
            except Exception:
                pass
        return metrics

    with ThreadPoolExecutor(max_workers=1) as ex:
        future = ex.submit(run)
        try:
            metrics = future.result(timeout=_TIMEOUT_SECONDS)
            return ModelFitResult(
                model_name=name,
                metrics=metrics,
                fit_time_seconds=round(time.perf_counter() - t0, 2),
            )
        except FuturesTimeout:
            return ModelFitResult(
                model_name=name,
                metrics={},
                fit_time_seconds=round(time.perf_counter() - t0, 2),
                error="Timed out",
            )
        except Exception as exc:
            return ModelFitResult(
                model_name=name,
                metrics={},
                fit_time_seconds=round(time.perf_counter() - t0, 2),
                error=str(exc)[:200],
            )


def _label(scoring: str) -> str:
    return {
        "accuracy": "accuracy",
        "f1_weighted": "f1",
        "roc_auc": "auc",
        "r2": "r2",
        "neg_root_mean_squared_error": "rmse",
    }.get(scoring, scoring)


def _safe(v: float) -> float:
    return round(v, 4) if not (math.isnan(v) or math.isinf(v)) else 0.0
