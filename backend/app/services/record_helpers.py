"""Shared helpers for attendance, academic and fee services."""

from __future__ import annotations

from datetime import date
from typing import Any
from uuid import UUID

from postgrest import SyncPostgrestClient

from app.core.errors import NotFoundError, UnprocessableError
from app.schemas.classes import class_label


def require_student(db: SyncPostgrestClient, student_id: UUID) -> dict[str, Any]:
    """Fetch a student the caller can see, or raise 404 (RLS decides)."""
    rows = (
        db.from_("students")
        .select("id,full_name,class_id,classes(name,section)")
        .eq("id", str(student_id))
        .limit(1)
        .execute()
        .data
    )
    if not rows:
        raise NotFoundError("Student not found.")
    return rows[0]


def require_class(db: SyncPostgrestClient, class_id: UUID) -> dict[str, Any]:
    rows = (
        db.from_("classes")
        .select("id,name,section,academic_year")
        .eq("id", str(class_id))
        .limit(1)
        .execute()
        .data
    )
    if not rows:
        raise NotFoundError("Class not found.")
    return rows[0]


def class_label_for(class_row: dict[str, Any]) -> str:
    return class_label(class_row["name"], class_row["section"])


def class_student_ids(db: SyncPostgrestClient, class_id: UUID, *, active_only: bool = True) -> list[UUID]:
    query = db.from_("students").select("id").eq("class_id", str(class_id))
    if active_only:
        query = query.eq("status", "active")
    rows = query.limit(1000).execute().data
    return [UUID(row["id"]) for row in rows]


def student_labels(db: SyncPostgrestClient, student_ids: list[UUID]) -> dict[str, tuple[str, str | None]]:
    """Map student id -> (name, class label) for rows the caller can see."""
    if not student_ids:
        return {}
    rows = (
        db.from_("students")
        .select("id,full_name,classes(name,section)")
        .in_("id", [str(s) for s in student_ids])
        .execute()
        .data
    )
    result: dict[str, tuple[str, str | None]] = {}
    for row in rows:
        klass = row.get("classes")
        label = class_label(klass["name"], klass["section"]) if klass else None
        result[row["id"]] = (row["full_name"], label)
    return result


def ensure_date_range(from_: date | None, to: date | None) -> None:
    if from_ and to and from_ > to:
        raise UnprocessableError(
            "The 'from' date must be on or before the 'to' date.",
            code="invalid_date_range",
        )


def apply_date_range(query: Any, column: str, from_: date | None, to: date | None) -> Any:
    if from_:
        query = query.gte(column, from_.isoformat())
    if to:
        query = query.lte(column, to.isoformat())
    return query


def attendance_percentage(present: int, late: int, absent: int) -> float | None:
    """late counts as present; excused days are not passed to this function."""
    countable = present + late + absent
    if countable == 0:
        return None
    return round(100.0 * (present + late) / countable, 1)
