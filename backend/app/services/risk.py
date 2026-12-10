"""Risk prediction orchestration.

Reads and feature collection use the caller's RLS-scoped data client. Only the
final insert into risk_predictions uses the service role, after access has been
established through the student and model lookups.
"""

from __future__ import annotations

import logging
from dataclasses import replace
from datetime import date
from typing import Any
from uuid import UUID

from postgrest import SyncPostgrestClient
from ustaad_ml import ModelInfo, compute_features
from ustaad_ml.baseline import BASELINE_MODEL_VERSION
from ustaad_ml.engine import ModelNotUsableError, load_engine_for_model

from app.core.errors import NotFoundError, ServiceUnavailableError
from app.db.pagination import fetch_page
from app.schemas.common import PageParams
from app.schemas.risk import (
    RecalculateResult,
    RiskFactorOut,
    RiskModelOut,
    RiskPredictionOut,
    RiskSummary,
    StudentRiskDetail,
    StudentRiskRow,
)
from app.services.record_helpers import require_student
from app.services.teachers import quote_filter_value

logger = logging.getLogger(__name__)

MODEL_COLUMNS = (
    "id,school_id,version,model_type,trained_on,n_train,n_positive,metrics,config,"
    "is_active,trained_at,artifact_path"
)
OVERVIEW_COLUMNS = (
    "student_id,full_name,gender,roll_number,student_status,class_id,class_label,academic_year,"
    "prediction_id,as_of_date,risk_level,risk_score,data_sufficiency,features,explanation,"
    "predicted_at,model_id,model_version,model_type,trained_on,model_metrics"
)
HISTORY_COLUMNS = (
    "id,student_id,model_id,as_of_date,risk_level,risk_score,data_sufficiency,features,"
    "explanation,created_by,created_at,ml_models(version,model_type,trained_on,metrics)"
)


def row_to_model(row: dict[str, Any]) -> RiskModelOut:
    return RiskModelOut.model_validate(row)


def row_to_prediction(row: dict[str, Any]) -> RiskPredictionOut:
    explanation = row.get("explanation") or []
    if isinstance(explanation, str):
        import json

        explanation = json.loads(explanation)
    model = row.get("ml_models") or {}
    return RiskPredictionOut(
        id=row["id"],
        student_id=row["student_id"],
        as_of_date=row["as_of_date"],
        risk_level=row["risk_level"],
        risk_score=float(row["risk_score"]),
        data_sufficiency=row["data_sufficiency"],
        features=row.get("features") or {},
        explanation=[RiskFactorOut.model_validate(factor) for factor in explanation],
        model_id=row["model_id"],
        model_version=row.get("model_version") or model.get("version"),
        model_type=row.get("model_type") or model.get("model_type"),
        trained_on=row.get("trained_on") or model.get("trained_on"),
        model_metrics=row.get("model_metrics") or model.get("metrics"),
        created_at=row.get("created_at"),
        created_by=row.get("created_by"),
    )


def row_to_student_risk(row: dict[str, Any]) -> StudentRiskRow:
    explanation = row.get("explanation")
    if isinstance(explanation, str):
        import json

        explanation = json.loads(explanation)
    return StudentRiskRow(
        **{
            key: value
            for key, value in row.items()
            if key
            in {
                "student_id",
                "full_name",
                "gender",
                "roll_number",
                "student_status",
                "class_id",
                "class_label",
                "academic_year",
                "prediction_id",
                "as_of_date",
                "risk_level",
                "risk_score",
                "data_sufficiency",
                "features",
                "predicted_at",
                "model_version",
                "model_type",
                "trained_on",
                "model_metrics",
            }
        },
        explanation=[RiskFactorOut.model_validate(f) for f in explanation] if explanation else None,
    )


class RiskService:
    def __init__(
        self,
        db: SyncPostgrestClient,
        service_db: SyncPostgrestClient,
        *,
        school_id: UUID,
        actor_id: UUID | None,
    ) -> None:
        self._db = db
        self._service_db = service_db
        self._school_id = school_id
        self._actor_id = actor_id

    # ------------------------------------------------------------------ model
    def _model_row(self) -> dict[str, Any]:
        school_rows = (
            self._db.from_("ml_models")
            .select(MODEL_COLUMNS)
            .eq("is_active", True)
            .eq("school_id", str(self._school_id))
            .limit(1)
            .execute()
            .data
        )
        if school_rows:
            return school_rows[0]
        global_rows = (
            self._db.from_("ml_models")
            .select(MODEL_COLUMNS)
            .eq("is_active", True)
            .is_("school_id", "null")
            .limit(1)
            .execute()
            .data
        )
        if not global_rows:
            raise ServiceUnavailableError("No active risk model is registered.")
        return global_rows[0]

    def model(self) -> RiskModelOut:
        return row_to_model(self._model_row())

    def _engine(self, model_row: dict[str, Any]):
        info = ModelInfo(
            version=model_row["version"],
            model_type=model_row["model_type"],
            trained_on=model_row["trained_on"],
            metrics=model_row.get("metrics"),
            config=model_row.get("config") or {},
            artifact_path=model_row.get("artifact_path"),
        )
        try:
            return load_engine_for_model(info)
        except ModelNotUsableError as exc:
            logger.error("Risk model %s is not usable: %s", model_row["version"], exc)
            raise ServiceUnavailableError(
                "The active risk model cannot be used. The baseline engine needs to be restored."
            ) from None

    # -------------------------------------------------------------- recalculation
    def recalculate(self, student_id: UUID) -> RiskPredictionOut:
        require_student(self._db, student_id)
        attendance = (
            self._db.from_("attendance_records")
            .select("attendance_date,status")
            .eq("student_id", str(student_id))
            .order("attendance_date", desc=True)
            .limit(2000)
            .execute()
            .data
        )
        academic = (
            self._db.from_("academic_records")
            .select("assessed_on,score,max_score")
            .eq("student_id", str(student_id))
            .order("assessed_on", desc=True)
            .limit(2000)
            .execute()
            .data
        )
        fees = (
            self._db.from_("fee_records")
            .select("fee_month,amount_due,amount_paid,due_date")
            .eq("student_id", str(student_id))
            .order("fee_month", desc=True)
            .limit(500)
            .execute()
            .data
        )
        features = compute_features(
            as_of_date=date.today(),
            attendance=attendance,
            academic=academic,
            fees=fees,
        )
        model_row = self._model_row()
        engine = self._engine(model_row)
        result = engine.predict(features)
        result = replace(
            result,
            model_version=model_row["version"],
            model_type=model_row["model_type"],
        )
        inserted = (
            self._service_db.from_("risk_predictions")
            .insert(
                {
                    "student_id": str(student_id),
                    "model_id": model_row["id"],
                    "as_of_date": features.as_of_date.isoformat(),
                    "risk_level": result.risk_level,
                    "risk_score": result.risk_score,
                    "data_sufficiency": result.data_sufficiency,
                    "features": result.features,
                    "explanation": [factor.to_dict() for factor in result.explanation],
                    "created_by": str(self._actor_id) if self._actor_id else None,
                }
            )
            .execute()
            .data[0]
        )
        return row_to_prediction({**inserted, "ml_models": model_row})

    def recalculate_visible(self) -> RecalculateResult:
        rows = (
            self._db.from_("students")
            .select("id")
            .eq("school_id", str(self._school_id))
            .eq("status", "active")
            .limit(1000)
            .execute()
            .data
        )
        counts = {"low": 0, "medium": 0, "high": 0, "limited": 0}
        model_version = BASELINE_MODEL_VERSION
        model_type = "baseline_rules"
        for row in rows:
            prediction = self.recalculate(UUID(row["id"]))
            counts[prediction.risk_level] += 1
            if prediction.data_sufficiency == "limited":
                counts["limited"] += 1
            model_version = prediction.model_version
            model_type = prediction.model_type
        return RecalculateResult(
            processed=len(rows),
            low=counts["low"],
            medium=counts["medium"],
            high=counts["high"],
            limited=counts["limited"],
            model_version=model_version,
            model_type=model_type,
        )

    # ------------------------------------------------------------------- reads
    def list(
        self,
        *,
        search: str | None,
        class_id: UUID | None,
        risk_level: str | None,
        student_status: str | None,
        page: PageParams,
    ) -> tuple[list[StudentRiskRow], int]:
        term = (search or "").strip()
        pattern = quote_filter_value(f"*{term}*") if term else None

        def build_query():
            query = self._db.from_("student_risk_overview").select(OVERVIEW_COLUMNS, count="exact")  # type: ignore[arg-type]
            if class_id:
                query = query.eq("class_id", str(class_id))
            if risk_level == "unanalysed":
                query = query.is_("risk_level", "null")
            elif risk_level:
                query = query.eq("risk_level", risk_level)
            if student_status:
                query = query.eq("student_status", student_status)
            if pattern:
                query = query.or_(f"full_name.ilike.{pattern},roll_number.ilike.{pattern}")
            return query.order("full_name")

        rows, total = fetch_page(build_query, page)
        return [row_to_student_risk(row) for row in rows], total

    def summary(self, *, class_id: UUID | None, student_status: str | None) -> RiskSummary:
        query = (
            self._db.from_("student_risk_overview")
            .select("risk_level,data_sufficiency")
            .limit(5000)
        )
        if class_id:
            query = query.eq("class_id", str(class_id))
        if student_status:
            query = query.eq("student_status", student_status)
        rows = query.execute().data
        counts = {"low": 0, "medium": 0, "high": 0, "limited": 0, "unanalysed": 0}
        for row in rows:
            level = row["risk_level"]
            if level is None:
                counts["unanalysed"] += 1
            else:
                counts[level] += 1
                if row["data_sufficiency"] == "limited":
                    counts["limited"] += 1
        return RiskSummary(total=len(rows), **counts)

    def get(self, student_id: UUID) -> StudentRiskDetail:
        rows = (
            self._db.from_("student_risk_overview")
            .select(OVERVIEW_COLUMNS)
            .eq("student_id", str(student_id))
            .limit(1)
            .execute()
            .data
        )
        if not rows:
            raise NotFoundError("Student not found.")
        overview = rows[0]
        history_rows = (
            self._db.from_("risk_predictions")
            .select(HISTORY_COLUMNS)
            .eq("student_id", str(student_id))
            .order("created_at", desc=True)
            .order("id", desc=True)
            .limit(50)
            .execute()
            .data
        )
        history = [row_to_prediction(row) for row in history_rows]
        latest = None
        if overview.get("prediction_id"):
            latest = RiskPredictionOut(
                id=overview["prediction_id"],
                student_id=student_id,
                as_of_date=overview["as_of_date"],
                risk_level=overview["risk_level"],
                risk_score=float(overview["risk_score"]),
                data_sufficiency=overview["data_sufficiency"],
                features=overview.get("features") or {},
                explanation=[RiskFactorOut.model_validate(f) for f in (overview.get("explanation") or [])],
                model_id=overview["model_id"],
                model_version=overview["model_version"],
                model_type=overview["model_type"],
                trained_on=overview["trained_on"],
                model_metrics=overview.get("model_metrics"),
                created_at=overview.get("predicted_at"),
            )
        return StudentRiskDetail(
            student_id=student_id,
            full_name=overview["full_name"],
            class_id=overview["class_id"],
            class_label=overview.get("class_label"),
            academic_year=overview.get("academic_year"),
            student_status=overview["student_status"],
            latest=latest,
            history=history,
            model=self.model(),
        )
