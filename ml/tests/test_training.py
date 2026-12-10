from __future__ import annotations

import json

import pytest

from ustaad_ml.engine import ModelNotUsableError, load_engine_for_model
from ustaad_ml.train import (
    MODEL_FEATURES,
    TrainingDataError,
    make_synthetic_dataset,
    train_from_dataframe,
    validate_training_data,
)
from ustaad_ml.types import ModelInfo


def test_training_refuses_small_or_unlabeled_data():
    frame = make_synthetic_dataset(20)
    with pytest.raises(TrainingDataError, match="At least 300"):
        validate_training_data(frame)
    with pytest.raises(TrainingDataError, match="dropout outcomes"):
        validate_training_data(frame, min_samples=10, min_positives=50)


def test_training_refuses_bad_labels_and_dates():
    frame = make_synthetic_dataset(30)
    frame.loc[0, "dropped_out"] = 2
    with pytest.raises(TrainingDataError, match="0 or 1"):
        validate_training_data(frame, min_samples=10, min_positives=2)
    frame = make_synthetic_dataset(30)
    frame.loc[0, "snapshot_date"] = "not-a-date"
    with pytest.raises(TrainingDataError, match="snapshot_date"):
        validate_training_data(frame, min_samples=10, min_positives=2)


def test_training_requires_feature_columns():
    frame = make_synthetic_dataset(30).drop(columns=[MODEL_FEATURES[0]])
    with pytest.raises(TrainingDataError, match="Missing required columns"):
        validate_training_data(frame, min_samples=10, min_positives=2)


def test_synthetic_model_is_labeled_and_never_active(tmp_path):
    frame = make_synthetic_dataset(260)
    result = train_from_dataframe(
        frame,
        output_dir=tmp_path,
        version="synthetic-test-v1",
        trained_on="synthetic",
        min_samples=100,
        min_positives=10,
    )
    card = json.loads(result.card_path.read_text())
    assert card["trained_on"] == "synthetic"
    assert card["is_active"] is False
    assert "PIPELINE TEST ONLY" in card["warning"]
    assert card["data"]["n_holdout"] > 0
    assert set(card["metrics"]) >= {"roc_auc", "average_precision", "precision_at_0_5", "recall_at_0_5"}
    assert all(0 <= value <= 1 for value in card["metrics"].values())

    with pytest.raises(ModelNotUsableError, match="cannot be used"):
        load_engine_for_model(ModelInfo(
            version="synthetic-test-v1", model_type="sklearn", trained_on="synthetic",
            artifact_path=str(result.artifact_path),
        ))


def test_baseline_metadata_does_not_need_metrics():
    engine = load_engine_for_model(ModelInfo(version="baseline-v1", model_type="baseline_rules", trained_on="none"))
    assert engine.model_type == "baseline_rules"
