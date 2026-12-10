"""Engine selection and optional trained-model loading."""

from __future__ import annotations

from typing import Protocol, runtime_checkable

from ustaad_ml.baseline import BaselineRiskEngine
from ustaad_ml.types import FeatureVector, ModelInfo, RiskResult


class ModelNotUsableError(RuntimeError):
    pass


@runtime_checkable
class RiskEngine(Protocol):
    model_type: str
    model_version: str

    def predict(self, features: FeatureVector) -> RiskResult: ...


def load_engine_for_model(model: ModelInfo, *, artifact_loader=None) -> RiskEngine:
    """Return an engine only when the model metadata is honest and usable.

    A synthetic model is a pipeline test only. It is never allowed to score real
    students. An active sklearn model must have been trained on real outcomes and
    have a readable artifact.
    """
    if model.model_type == "baseline_rules":
        return BaselineRiskEngine()
    if model.model_type != "sklearn":
        raise ModelNotUsableError(f"Unknown model type: {model.model_type}")
    if model.trained_on != "real":
        raise ModelNotUsableError(
            f"Model {model.version} was trained on '{model.trained_on}' data and cannot be used for real predictions."
        )
    if not model.artifact_path:
        raise ModelNotUsableError(f"Model {model.version} has no artifact path.")

    loader = artifact_loader or _load_joblib
    try:
        artifact = loader(model.artifact_path)
    except Exception as exc:
        raise ModelNotUsableError(f"Model {model.version} could not be loaded.") from exc
    from ustaad_ml.trained import SklearnRiskEngine

    return SklearnRiskEngine(artifact, model=model)


def _load_joblib(path: str):
    import joblib

    return joblib.load(path)
