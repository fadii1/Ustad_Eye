"""Inference adapter for a trained scikit-learn model.

Training writes a model card with held-out metrics. This class never invents
metrics or explanations. If feature importances are unavailable, the explanation
still states that a trained model produced the result and describes the raw
factors without attributing causality.
"""

from __future__ import annotations

from typing import Any

from ustaad_ml.baseline import _academic, _attendance, _fees, _missing_message  # reuse wording only
from ustaad_ml.types import Factor, FeatureVector, ModelInfo, RiskResult


class SklearnRiskEngine:
    model_type = "sklearn"

    def __init__(self, artifact: dict[str, Any], *, model: ModelInfo) -> None:
        self._model = artifact["model"]
        self._feature_names: list[str] = list(artifact["feature_names"])
        self.model_version = model.version
        self._model_info = model

    def predict(self, features: FeatureVector) -> RiskResult:
        import numpy as np

        values = features.model_values(self._feature_names)
        row = np.array([[np.nan if value is None else value for value in values]], dtype=float)
        probability = float(self._model.predict_proba(row)[0][1])
        thresholds = (self._model_info.config or {}).get("level_thresholds", {"medium": 0.35, "high": 0.65})
        level = "high" if probability >= thresholds["high"] else "medium" if probability >= thresholds["medium"] else "low"
        factors = _plain_factors(features)
        factors.insert(
            0,
            Factor(
                indicator="model",
                code="trained_model",
                message=(
                    "A trained model estimated this risk from historical school records. "
                    "The score reflects patterns in past outcomes and is not a certainty about this student."
                ),
                severity="info",
                value=round(probability, 4),
            ),
        )
        return RiskResult(
            risk_level=level,
            risk_score=round(probability, 4),
            data_sufficiency=features.data_sufficiency,
            features=features.to_dict(),
            explanation=factors,
            model_type=self.model_type,
            model_version=self.model_version,
        )


def _plain_factors(features: FeatureVector) -> list[Factor]:
    """Describe available signals without claiming causal feature importance."""
    factors: list[Factor] = []
    for indicator, evaluator in (("attendance", _attendance), ("academic", _academic), ("fees", _fees)):
        result = evaluator(features)
        if result is None:
            factors.append(
                Factor(
                    indicator=indicator,
                    code=f"{indicator}_missing",
                    message=_missing_message(indicator),
                    severity="warning",
                )
            )
        else:
            factors.extend(result[1])
    if features.data_sufficiency == "limited":
        factors.append(
            Factor(
                indicator="data",
                code="limited_data",
                message="Some records are missing, so this prediction is less reliable.",
                severity="warning",
                value=list(features.missing_indicators),
            )
        )
    return factors
