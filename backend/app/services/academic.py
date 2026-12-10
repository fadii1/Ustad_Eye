"""Quiz and test scores."""

from __future__ import annotations

from datetime import date
from typing import Any
from uuid import UUID

from postgrest import SyncPostgrestClient

from app.core.errors import NotFoundError, UnprocessableError
from app.db.pagination import fetch_page
from app.schemas.academic import (
    AcademicCreate,
    AcademicHistory,
    AcademicRecordOut,
    AcademicSummary,
    AcademicUpdate,
    BulkResult,
)
from app.schemas.common import PageParams
from app.services.record_helpers import (
    apply_date_range,
    ensure_date_range,
    require_student,
    student_labels,
)
from app.services.teachers import quote_filter_value

ACADEMIC_COLUMNS = (
    "id,student_id,subject,assessment_type,title,score,max_score,assessed_on,"
    "recorded_by,created_at,updated_at"
)


def _percentage(score: Any, max_score: Any) -> float:
    maximum = float(max_score)
    return round(100.0 * float(score) / maximum, 1) if maximum > 0 else 0.0


def row_to_academic(
    row: dict[str, Any], labels: dict[str, tuple[str, str | None]] | None = None
) -> AcademicRecordOut:
    name = class_label = None
    if labels and row["student_id"] in labels:
        name, class_label = labels[row["student_id"]]
    return AcademicRecordOut(
        **row,
        student_name=name,
        class_label=class_label,
        percentage=_percentage(row["score"], row["max_score"]),
    )


class AcademicService:
    def __init__(self, db: SyncPostgrestClient, *, actor_id: UUID) -> None:
        self._db = db
        self._actor_id = actor_id

    def list(
        self,
        *,
        student_id: UUID | None,
        class_id: UUID | None,
        assessment_type: str | None,
        search: str | None,
        from_: date | None,
        to: date | None,
        page: PageParams,
    ) -> tuple[list[AcademicRecordOut], int]:
        ensure_date_range(from_, to)
        ids = None
        if class_id:
            rows = (
                self._db.from_("students")
                .select("id")
                .eq("class_id", str(class_id))
                .execute()
                .data
            )
            ids = [UUID(row["id"]) for row in rows]
            if not ids:
                return [], 0
        term = (search or "").strip()
        pattern = quote_filter_value(f"*{term}*") if term else None

        def build_query():
            query = self._db.from_("academic_records").select(ACADEMIC_COLUMNS, count="exact")  # type: ignore[arg-type]
            if student_id:
                query = query.eq("student_id", str(student_id))
            if ids is not None:
                query = query.in_("student_id", [str(i) for i in ids])
            if assessment_type:
                query = query.eq("assessment_type", assessment_type)
            if pattern:
                query = query.or_(f"subject.ilike.{pattern},title.ilike.{pattern}")
            query = apply_date_range(query, "assessed_on", from_, to)
            return query.order("assessed_on", desc=True).order("created_at", desc=True)

        rows, total = fetch_page(build_query, page)
        labels = student_labels(self._db, [UUID(row["student_id"]) for row in rows])
        return [row_to_academic(row, labels) for row in rows], total

    def create(self, payload: AcademicCreate) -> AcademicRecordOut:
        require_student(self._db, payload.student_id)
        data = payload.model_dump()
        data["student_id"] = str(payload.student_id)
        data["assessed_on"] = payload.assessed_on.isoformat()
        data["recorded_by"] = str(self._actor_id)
        row = self._db.from_("academic_records").insert(data).execute().data[0]
        labels = student_labels(self._db, [payload.student_id])
        return row_to_academic(row, labels)

    def create_bulk(self, records: list[AcademicCreate]) -> BulkResult:
        student_ids = list({record.student_id for record in records})
        accessible = (
            self._db.from_("students")
            .select("id")
            .in_("id", [str(s) for s in student_ids])
            .execute()
            .data
        )
        if len(accessible) != len(student_ids):
            raise UnprocessableError(
                "One or more students were not found in your classes.", code="student_not_found"
            )
        rows = []
        for record in records:
            data = record.model_dump()
            data["student_id"] = str(record.student_id)
            data["assessed_on"] = record.assessed_on.isoformat()
            data["recorded_by"] = str(self._actor_id)
            rows.append(data)
        self._db.from_("academic_records").insert(rows).execute()
        return BulkResult(saved=len(rows))

    def update(self, record_id: UUID, payload: AcademicUpdate) -> AcademicRecordOut:
        rows = (
            self._db.from_("academic_records")
            .select(ACADEMIC_COLUMNS)
            .eq("id", str(record_id))
            .limit(1)
            .execute()
            .data
        )
        if not rows:
            raise NotFoundError("Academic record not found.")
        current = rows[0]
        merged_score = payload.score if payload.score is not None else float(current["score"])
        merged_max = payload.max_score if payload.max_score is not None else float(current["max_score"])
        if merged_score > merged_max:
            raise UnprocessableError(
                "The score cannot be more than the maximum score.", code="score_above_maximum"
            )
        changes = payload.model_dump(exclude_unset=True)
        if "assessed_on" in changes:
            changes["assessed_on"] = changes["assessed_on"].isoformat()
        changes["recorded_by"] = str(self._actor_id)
        self._db.from_("academic_records").update(changes).eq("id", str(record_id)).execute()
        updated = (
            self._db.from_("academic_records")
            .select(ACADEMIC_COLUMNS)
            .eq("id", str(record_id))
            .limit(1)
            .execute()
            .data
        )
        labels = student_labels(self._db, [UUID(current["student_id"])])
        return row_to_academic(updated[0], labels)

    def delete(self, record_id: UUID) -> None:
        rows = (
            self._db.from_("academic_records")
            .select("id")
            .eq("id", str(record_id))
            .limit(1)
            .execute()
            .data
        )
        if not rows:
            raise NotFoundError("Academic record not found.")
        self._db.from_("academic_records").delete().eq("id", str(record_id)).execute()

    def history(self, student_id: UUID, *, from_: date | None, to: date | None) -> AcademicHistory:
        ensure_date_range(from_, to)
        require_student(self._db, student_id)
        query = self._db.from_("academic_records").select(ACADEMIC_COLUMNS).eq("student_id", str(student_id))
        query = apply_date_range(query, "assessed_on", from_, to)
        rows = query.order("assessed_on", desc=True).limit(2000).execute().data
        labels = student_labels(self._db, [student_id])
        items = [row_to_academic(row, labels) for row in rows]
        percentages = [item.percentage for item in items]
        return AcademicHistory(
            student_id=student_id,
            summary=AcademicSummary(
                record_count=len(items),
                average_percentage=round(sum(percentages) / len(percentages), 1) if percentages else None,
                latest_assessed_on=items[0].assessed_on if items else None,
            ),
            items=items,
        )
