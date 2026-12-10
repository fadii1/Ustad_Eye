"""Train a real dropout model only when enough real outcomes exist.

Usage (from the repository root, after installing `ml/requirements-train.txt`):

    python -m ustaad_ml.train path/to/snapshots.csv --output-dir artifacts/my-model --version my-model-v1

CSV columns: snapshot_date, dropped_out (0/1), and the feature columns in
MODEL_FEATURES. The latest 25% of snapshots are held out for evaluation.

The output is never activated automatically. Synthetic mode exists only to prove
that the pipeline runs and is always labeled `trained_on=synthetic`.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

MODEL_FEATURES = [
    "attendance_days_recorded",
    "attendance_pct_30d",
    "attendance_change_30d",
    "absence_streak",
    "academic_count_60d",
    "academic_average_60d",
    "academic_trend_30d",
    "academic_low_count_60d",
    "fee_months_recorded_6m",
    "fee_overdue_count_6m",
    "fee_consecutive_unpaid_months",
    "fee_outstanding_ratio_6m",
]

DEFAULT_MIN_SAMPLES = 300
DEFAULT_MIN_POSITIVES = 30
LABEL_COLUMN = "dropped_out"
DATE_COLUMN = "snapshot_date"


class TrainingDataError(ValueError):
    """The data is not sufficient for an honest trained model."""


@dataclass(frozen=True)
class TrainingResult:
    artifact_path: Path
    card_path: Path
    card: dict[str, Any]


def validate_training_data(
    frame,
    *,
    min_samples: int = DEFAULT_MIN_SAMPLES,
    min_positives: int = DEFAULT_MIN_POSITIVES,
) -> None:
    import pandas as pd

    missing = [column for column in [DATE_COLUMN, LABEL_COLUMN, *MODEL_FEATURES] if column not in frame.columns]
    if missing:
        raise TrainingDataError(f"Missing required columns: {', '.join(missing)}")
    if len(frame) < min_samples:
        raise TrainingDataError(
            f"At least {min_samples} labeled snapshots are required; only {len(frame)} were provided. "
            "Keep using the clearly labeled baseline engine."
        )
    labels = pd.to_numeric(frame[LABEL_COLUMN], errors="coerce")
    if labels.isna().any() or not set(labels.unique()) <= {0, 1}:
        raise TrainingDataError("'dropped_out' must contain only 0 or 1.")
    positives = int((labels == 1).sum())
    negatives = int((labels == 0).sum())
    if positives < min_positives:
        raise TrainingDataError(
            f"At least {min_positives} real dropout outcomes are required; only {positives} were provided."
        )
    if negatives < min_positives:
        raise TrainingDataError(
            f"At least {min_positives} non-dropout outcomes are required; only {negatives} were provided."
        )
    dates = pd.to_datetime(frame[DATE_COLUMN], errors="coerce")
    if dates.isna().any():
        raise TrainingDataError("Every row needs a valid snapshot_date.")


def train_from_dataframe(
    frame,
    *,
    output_dir: str | Path,
    version: str,
    trained_on: str = "real",
    min_samples: int = DEFAULT_MIN_SAMPLES,
    min_positives: int = DEFAULT_MIN_POSITIVES,
) -> TrainingResult:
    """Fit and evaluate a candidate model on a time-based holdout.

    The returned card's `is_active` is False. Registering and activating a model
    is a separate, deliberate operation.
    """
    if trained_on not in {"real", "synthetic"}:
        raise ValueError("trained_on must be 'real' or 'synthetic'")
    validate_training_data(frame, min_samples=min_samples, min_positives=min_positives)

    import joblib
    import pandas as pd
    from sklearn.calibration import CalibratedClassifierCV
    from sklearn.ensemble import HistGradientBoostingClassifier
    from sklearn.impute import SimpleImputer
    from sklearn.linear_model import LogisticRegression
    from sklearn.metrics import (
        average_precision_score,
        brier_score_loss,
        precision_score,
        recall_score,
        roc_auc_score,
    )
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler

    output = Path(output_dir)
    output.mkdir(parents=True, exist_ok=True)
    ordered = frame.sort_values(DATE_COLUMN).reset_index(drop=True)
    split_at = max(1, int(len(ordered) * 0.75))
    if split_at >= len(ordered):
        split_at = len(ordered) - 1
    train = ordered.iloc[:split_at]
    holdout = ordered.iloc[split_at:]
    if train[LABEL_COLUMN].nunique() < 2 or holdout[LABEL_COLUMN].nunique() < 2:
        raise TrainingDataError(
            "Both the training period and the later holdout need dropout and non-dropout outcomes. "
            "Collect a longer history before training."
        )
    if min(train[LABEL_COLUMN].value_counts()) < 3:
        raise TrainingDataError("The training period needs at least 3 outcomes of each class for calibration.")

    x_train = train[MODEL_FEATURES].astype(float)
    y_train = train[LABEL_COLUMN].astype(int)
    x_holdout = holdout[MODEL_FEATURES].astype(float)
    y_holdout = holdout[LABEL_COLUMN].astype(int)

    candidates = {
        "logistic_regression": make_pipeline(
            SimpleImputer(strategy="median", add_indicator=True),
            StandardScaler(),
            LogisticRegression(max_iter=2000, class_weight="balanced", random_state=42),
        ),
        "gradient_boosting": make_pipeline(
            SimpleImputer(strategy="median", add_indicator=True),
            HistGradientBoostingClassifier(
                max_iter=150,
                learning_rate=0.08,
                max_leaf_nodes=15,
                class_weight="balanced",
                random_state=42,
            ),
        ),
    }

    evaluated: dict[str, dict[str, Any]] = {}
    best_name = None
    best_model = None
    best_ap = -1.0
    for name, pipeline in candidates.items():
        model = CalibratedClassifierCV(estimator=pipeline, method="sigmoid", cv=3)
        model.fit(x_train, y_train)
        probabilities = model.predict_proba(x_holdout)[:, 1]
        predictions = (probabilities >= 0.5).astype(int)
        metrics = {
            "roc_auc": float(roc_auc_score(y_holdout, probabilities)),
            "average_precision": float(average_precision_score(y_holdout, probabilities)),
            "brier_score": float(brier_score_loss(y_holdout, probabilities)),
            "precision_at_0_5": float(precision_score(y_holdout, predictions, zero_division=0)),
            "recall_at_0_5": float(recall_score(y_holdout, predictions, zero_division=0)),
        }
        evaluated[name] = metrics
        if metrics["average_precision"] > best_ap:
            best_name, best_model, best_ap = name, model, metrics["average_precision"]

    assert best_model is not None and best_name is not None
    metrics = evaluated[best_name]
    card = {
        "version": version,
        "model_type": "sklearn",
        "trained_on": trained_on,
        "is_active": False,
        "feature_names": MODEL_FEATURES,
        "selected_candidate": best_name,
        "candidates": evaluated,
        "metrics": metrics,
        "thresholds": {"medium": 0.35, "high": 0.65, "classification": 0.5},
        "data": {
            "n_rows": int(len(ordered)),
            "n_train": int(len(train)),
            "n_holdout": int(len(holdout)),
            "n_positive": int((ordered[LABEL_COLUMN] == 1).sum()),
            "n_negative": int((ordered[LABEL_COLUMN] == 0).sum()),
            "train_end": str(pd.to_datetime(train[DATE_COLUMN].max()).date()),
            "holdout_start": str(pd.to_datetime(holdout[DATE_COLUMN].min()).date()),
            "holdout_end": str(pd.to_datetime(holdout[DATE_COLUMN].max()).date()),
        },
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "warning": (
            "Held-out metrics describe this dataset only. They are not a promise of future performance."
            if trained_on == "real"
            else "PIPELINE TEST ONLY: trained on generated data. This model must never be used for real students."
        ),
    }
    artifact = {"model": best_model, "feature_names": MODEL_FEATURES, "version": version}
    artifact_path = output / "model.joblib"
    card_path = output / "model_card.json"
    joblib.dump(artifact, artifact_path)
    card_path.write_text(json.dumps(card, indent=2), encoding="utf-8")
    return TrainingResult(artifact_path=artifact_path, card_path=card_path, card=card)


def make_synthetic_dataset(n: int = 240, *, seed: int = 42):
    """Generated data for testing the pipeline. NEVER use for a real school."""
    import numpy as np
    import pandas as pd

    rng = np.random.default_rng(seed)
    start = date(2024, 1, 1)
    rows = []
    for index in range(n):
        attendance = float(np.clip(rng.normal(85, 12), 25, 100))
        academic = float(np.clip(rng.normal(68, 18), 5, 100))
        overdue = int(rng.poisson(0.45))
        unpaid = int(rng.poisson(0.5))
        outstanding = float(np.clip(rng.beta(1.2, 4), 0, 1))
        change = float(np.clip(rng.normal(0, 8), -35, 25))
        trend = float(np.clip(rng.normal(0, 8), -30, 25))
        low_scores = int(rng.poisson(0.5))
        absence_streak = int(rng.poisson(0.4))
        logits = (
            -4.0
            + 0.045 * (75 - attendance)
            + 0.04 * (60 - academic)
            + 0.45 * overdue
            + 0.35 * unpaid
            + 1.5 * outstanding
            - 0.04 * change
            - 0.03 * trend
            + 0.35 * low_scores
            + 0.5 * absence_streak
        )
        probability = 1 / (1 + np.exp(-logits))
        rows.append(
            {
                DATE_COLUMN: start + timedelta(days=index // 2),
                LABEL_COLUMN: int(rng.random() < probability),
                "attendance_days_recorded": int(rng.integers(15, 31)),
                "attendance_pct_30d": attendance,
                "attendance_change_30d": change,
                "absence_streak": absence_streak,
                "academic_count_60d": int(rng.integers(2, 10)),
                "academic_average_60d": academic,
                "academic_trend_30d": trend,
                "academic_low_count_60d": low_scores,
                "fee_months_recorded_6m": int(rng.integers(0, 7)),
                "fee_overdue_count_6m": overdue,
                "fee_consecutive_unpaid_months": unpaid,
                "fee_outstanding_ratio_6m": outstanding,
            }
        )
    return pd.DataFrame(rows)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("csv", nargs="?", help="CSV with real labeled snapshots")
    parser.add_argument("--output-dir", required=True)
    parser.add_argument("--version", required=True)
    parser.add_argument("--min-samples", type=int, default=DEFAULT_MIN_SAMPLES)
    parser.add_argument("--min-positives", type=int, default=DEFAULT_MIN_POSITIVES)
    parser.add_argument(
        "--synthetic-demo",
        type=int,
        metavar="N",
        help="Generate N synthetic rows only to test the pipeline. Output is never for real students.",
    )
    args = parser.parse_args(argv)

    import pandas as pd

    if args.synthetic_demo:
        frame = make_synthetic_dataset(args.synthetic_demo)
        trained_on = "synthetic"
    else:
        if not args.csv:
            parser.error("provide a CSV of real snapshots, or --synthetic-demo for a pipeline test")
        frame = pd.read_csv(args.csv)
        trained_on = "real"

    try:
        result = train_from_dataframe(
            frame,
            output_dir=args.output_dir,
            version=args.version,
            trained_on=trained_on,
            min_samples=args.min_samples,
            min_positives=args.min_positives,
        )
    except TrainingDataError as exc:
        print(f"Training refused: {exc}")
        return 2
    print(f"Model written to {result.artifact_path}")
    print(f"Model card written to {result.card_path}")
    print("The model is NOT active. Review the held-out metrics before registering it.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
