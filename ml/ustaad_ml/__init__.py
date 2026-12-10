"""Ustaad's Eye risk engine.

The baseline engine is deterministic and transparent. It does not claim to be a
trained model and has no accuracy metrics. A scikit-learn engine can be added later
only after passing the training data-sufficiency gates in `train.py`.
"""

from ustaad_ml.baseline import BASELINE_CONFIG, BASELINE_MODEL_VERSION, BaselineRiskEngine
from ustaad_ml.engine import RiskEngine, load_engine_for_model
from ustaad_ml.features import compute_features
from ustaad_ml.types import Factor, FeatureVector, ModelInfo, RiskResult

__all__ = [
    "BASELINE_CONFIG",
    "BASELINE_MODEL_VERSION",
    "BaselineRiskEngine",
    "Factor",
    "FeatureVector",
    "ModelInfo",
    "RiskEngine",
    "RiskResult",
    "compute_features",
    "load_engine_for_model",
]
