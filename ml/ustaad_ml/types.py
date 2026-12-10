"""Data structures shared by feature calculation, baseline and trained engines."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import date
from typing import Any

RiskLevel = str  # "low" | "medium" | "high"
Sufficiency = str  # "ok" | "limited"


@dataclass(frozen=True)
class FeatureVector:
    as_of_date: date

    attendance_days_recorded: int = 0
    attendance_pct_30d: float | None = None
    attendance_pct_previous_30d: float | None = None
    attendance_change_30d: float | None = None
    absence_streak: int = 0

    academic_count_60d: int = 0
    academic_average_60d: float | None = None
    academic_trend_30d: float | None = None
    academic_low_count_60d: int = 0

    fee_months_recorded_6m: int = 0
    fee_overdue_count_6m: int = 0
    fee_consecutive_unpaid_months: int = 0
    fee_outstanding_ratio_6m: float | None = None

    data_sufficiency: Sufficiency = "limited"
    missing_indicators: tuple[str, ...] = ()

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data["as_of_date"] = self.as_of_date.isoformat()
        data["missing_indicators"] = list(self.missing_indicators)
        return data

    def model_values(self, feature_names: list[str]) -> list[float | None]:
        data = self.to_dict()
        return [data.get(name) for name in feature_names]


@dataclass(frozen=True)
class Factor:
    indicator: str  # attendance | academic | fees | data | model
    code: str
    message: str
    severity: str = "info"  # info | warning | high
    value: Any = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class RiskResult:
    risk_level: RiskLevel
    risk_score: float
    data_sufficiency: Sufficiency
    features: dict[str, Any]
    explanation: list[Factor]
    model_type: str
    model_version: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "risk_level": self.risk_level,
            "risk_score": self.risk_score,
            "data_sufficiency": self.data_sufficiency,
            "features": self.features,
            "explanation": [factor.to_dict() for factor in self.explanation],
            "model_type": self.model_type,
            "model_version": self.model_version,
        }


@dataclass(frozen=True)
class ModelInfo:
    version: str
    model_type: str
    trained_on: str
    metrics: dict[str, Any] | None = None
    config: dict[str, Any] = field(default_factory=dict)
    artifact_path: str | None = None
