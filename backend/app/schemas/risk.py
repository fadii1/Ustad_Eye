from __future__ import annotations

from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.common import Page

RiskLevel = Literal["low", "medium", "high"]
DataSufficiency = Literal["ok", "limited"]


class RiskModelOut(BaseModel):
    id: UUID
    version: str
    model_type: Literal["baseline_rules", "sklearn"]
    trained_on: Literal["none", "real", "synthetic"]
    is_active: bool
    school_id: UUID | None
    n_train: int
    n_positive: int
    metrics: dict[str, Any] | None = None
    config: dict[str, Any] = Field(default_factory=dict)
    trained_at: datetime | None = None


class RiskFactorOut(BaseModel):
    indicator: str
    code: str
    message: str
    severity: str = "info"
    value: Any = None


class RiskPredictionOut(BaseModel):
    id: UUID
    student_id: UUID
    as_of_date: date
    risk_level: RiskLevel
    risk_score: float
    data_sufficiency: DataSufficiency
    features: dict[str, Any]
    explanation: list[RiskFactorOut]
    model_id: UUID
    model_version: str
    model_type: str
    trained_on: str
    model_metrics: dict[str, Any] | None = None
    created_at: datetime | None = None
    created_by: UUID | None = None


class StudentRiskRow(BaseModel):
    student_id: UUID
    full_name: str
    gender: str
    roll_number: str | None
    student_status: str
    class_id: UUID | None
    class_label: str | None
    academic_year: str | None
    prediction_id: UUID | None = None
    as_of_date: date | None = None
    risk_level: RiskLevel | None = None
    risk_score: float | None = None
    data_sufficiency: DataSufficiency | None = None
    explanation: list[RiskFactorOut] | None = None
    features: dict[str, Any] | None = None
    predicted_at: datetime | None = None
    model_version: str | None = None
    model_type: str | None = None
    trained_on: str | None = None
    model_metrics: dict[str, Any] | None = None


class StudentRiskPage(Page[StudentRiskRow]):
    pass


class StudentRiskDetail(BaseModel):
    student_id: UUID
    full_name: str
    class_id: UUID | None
    class_label: str | None
    academic_year: str | None
    student_status: str
    latest: RiskPredictionOut | None
    history: list[RiskPredictionOut]
    model: RiskModelOut


class RecalculateResult(BaseModel):
    processed: int
    low: int
    medium: int
    high: int
    limited: int
    model_version: str
    model_type: str


class RiskSummary(BaseModel):
    total: int
    low: int
    medium: int
    high: int
    limited: int
    unanalysed: int
