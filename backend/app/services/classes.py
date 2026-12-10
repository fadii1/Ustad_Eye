"""Class management and teacher assignments (administrators).

All queries use the caller's data client, so RLS confines them to their school. The
service performs friendly validation first, and database triggers are the final guard.
"""

from __future__ import annotations

import logging
from typing import Any
from uuid import UUID

from postgrest import SyncPostgrestClient

from app.core.errors import NotFoundError, UnprocessableError
from app.db.pagination import fetch_page
from app.schemas.classes import (
    ClassCreate,
    ClassOut,
    ClassTeacherOut,
    TeacherAssignment,
    TeacherClassAssignment,
    class_label,
    parse_embedded_count,
)
from app.schemas.common import PageParams
from app.schemas.students import StudentOut
from app.services.teachers import quote_filter_value

logger = logging.getLogger(__name__)

# One round trip: the class, its teachers and the number of students in it.
CLASS_SELECT = (
    "id,name,section,academic_year,created_at,updated_at,"
    "teachers:class_teachers(teacher_id,profile:profiles(id,full_name)),students(count)"
)


def row_to_class(row: dict[str, Any]) -> ClassOut:
    teachers = []
    for assignment in row.get("teachers") or []:
        profile = assignment.get("profile")
        if profile:
            teachers.append(ClassTeacherOut(id=profile["id"], full_name=profile["full_name"]))
    teachers.sort(key=lambda t: t.full_name.lower())
    return ClassOut(
        id=row["id"],
        name=row["name"],
        section=row["section"],
        academic_year=row["academic_year"],
        label=class_label(row["name"], row["section"]),
        student_count=parse_embedded_count(row.get("students")),
        teachers=teachers,
        created_at=row.get("created_at"),
        updated_at=row.get("updated_at"),
    )


class ClassService:
    def __init__(self, db: SyncPostgrestClient, *, school_id: UUID) -> None:
        self._db = db
        self._school_id = school_id

    def list(
        self,
        *,
        search: str | None,
        academic_year: str | None,
        page: PageParams,
    ) -> tuple[list[ClassOut], int]:
        term = (search or "").strip()
        pattern = quote_filter_value(f"*{term}*") if term else None

        def build_query():
            query = self._db.from_("classes").select(CLASS_SELECT, count="exact")  # type: ignore[arg-type]
            if academic_year:
                query = query.eq("academic_year", academic_year)
            if pattern:
                query = query.or_(f"name.ilike.{pattern},section.ilike.{pattern}")
            return query.order("academic_year", desc=True).order("name").order("section")

        rows, total = fetch_page(build_query, page)
        return [row_to_class(row) for row in rows], total

    def get(self, class_id: UUID) -> ClassOut:
        rows = (
            self._db.from_("classes")
            .select(CLASS_SELECT)
            .eq("id", str(class_id))
            .limit(1)
            .execute()
            .data
        )
        if not rows:
            raise NotFoundError("Class not found.")
        return row_to_class(rows[0])

    def create(self, payload: ClassCreate) -> ClassOut:
        row = (
            self._db.from_("classes")
            .insert(
                {
                    "school_id": str(self._school_id),
                    "name": payload.name,
                    "section": payload.section,
                    "academic_year": payload.academic_year,
                }
            )
            .execute()
            .data[0]
        )
        return self.get(UUID(row["id"]))

    def update(self, class_id: UUID, changes: dict[str, Any]) -> ClassOut:
        if not changes:
            raise UnprocessableError("Provide at least one field to update.")
        self.get(class_id)  # 404 (and therefore RLS) before touching the row
        self._db.from_("classes").update(changes).eq("id", str(class_id)).execute()
        return self.get(class_id)

    def delete(self, class_id: UUID) -> None:
        self.get(class_id)
        self._db.from_("classes").delete().eq("id", str(class_id)).execute()

    def students(self, class_id: UUID, page: PageParams) -> tuple[list[StudentOut], int]:
        from app.services.students import STUDENT_SELECT, row_to_student

        self.get(class_id)

        def build_query():
            return (
                self._db.from_("students")
                .select(STUDENT_SELECT, count="exact")  # type: ignore[arg-type]
                .eq("class_id", str(class_id))
                .order("full_name")
            )

        rows, total = fetch_page(build_query, page)
        return [row_to_student(row) for row in rows], total

    # ------------------------------------------------------------- assignments
    def set_teachers(self, class_id: UUID, payload: TeacherAssignment) -> ClassOut:
        self.get(class_id)
        requested = list(dict.fromkeys(payload.teacher_ids))
        self._validate_teachers(requested)
        current = self._teacher_ids(class_id)

        self._db.from_("class_teachers").delete().eq("class_id", str(class_id)).execute()
        if requested:
            try:
                self._db.from_("class_teachers").insert(
                    [{"class_id": str(class_id), "teacher_id": str(t)} for t in requested]
                ).execute()
            except Exception:
                self._restore_class_teachers(class_id, current)
                raise
        return self.get(class_id)

    def set_classes_for_teacher(self, teacher_id: UUID, payload: TeacherClassAssignment) -> list[ClassOut]:
        self._require_teacher(teacher_id)
        requested = list(dict.fromkeys(payload.class_ids))
        self._validate_classes(requested)
        current = self._class_ids_for_teacher(teacher_id)

        self._db.from_("class_teachers").delete().eq("teacher_id", str(teacher_id)).execute()
        if requested:
            try:
                self._db.from_("class_teachers").insert(
                    [{"class_id": str(c), "teacher_id": str(teacher_id)} for c in requested]
                ).execute()
            except Exception:
                self._restore_teacher_classes(teacher_id, current)
                raise
        return [self.get(class_id) for class_id in requested]

    def class_ids_for_teacher(self, teacher_id: UUID) -> list[UUID]:
        self._require_teacher(teacher_id)
        return self._class_ids_for_teacher(teacher_id)

    def _teacher_ids(self, class_id: UUID) -> list[UUID]:
        rows = (
            self._db.from_("class_teachers").select("teacher_id").eq("class_id", str(class_id)).execute().data
        )
        return [UUID(r["teacher_id"]) for r in rows]

    def _class_ids_for_teacher(self, teacher_id: UUID) -> list[UUID]:
        rows = (
            self._db.from_("class_teachers")
            .select("class_id")
            .eq("teacher_id", str(teacher_id))
            .execute()
            .data
        )
        return [UUID(r["class_id"]) for r in rows]

    def _restore_class_teachers(self, class_id: UUID, teacher_ids: list[UUID]) -> None:
        try:
            self._db.from_("class_teachers").delete().eq("class_id", str(class_id)).execute()
            if teacher_ids:
                self._db.from_("class_teachers").insert(
                    [{"class_id": str(class_id), "teacher_id": str(t)} for t in teacher_ids]
                ).execute()
        except Exception:
            logger.error("Could not restore the old teacher assignments for class %s", class_id)

    def _restore_teacher_classes(self, teacher_id: UUID, class_ids: list[UUID]) -> None:
        try:
            self._db.from_("class_teachers").delete().eq("teacher_id", str(teacher_id)).execute()
            if class_ids:
                self._db.from_("class_teachers").insert(
                    [{"class_id": str(c), "teacher_id": str(teacher_id)} for c in class_ids]
                ).execute()
        except Exception:
            logger.error("Could not restore the old class assignments for teacher %s", teacher_id)

    def _validate_teachers(self, teacher_ids: list[UUID]) -> None:
        if not teacher_ids:
            return
        rows = (
            self._db.from_("profiles")
            .select("id")
            .eq("role", "teacher")
            .in_("id", [str(t) for t in teacher_ids])
            .execute()
            .data
        )
        if len(rows) != len(teacher_ids):
            raise UnprocessableError(
                "One or more selected teachers were not found in your school.",
                code="invalid_teachers",
            )

    def _validate_classes(self, class_ids: list[UUID]) -> None:
        if not class_ids:
            return
        rows = (
            self._db.from_("classes")
            .select("id")
            .in_("id", [str(c) for c in class_ids])
            .execute()
            .data
        )
        if len(rows) != len(class_ids):
            raise UnprocessableError(
                "One or more selected classes were not found in your school.",
                code="invalid_classes",
            )

    def _require_teacher(self, teacher_id: UUID) -> None:
        rows = (
            self._db.from_("profiles")
            .select("id")
            .eq("id", str(teacher_id))
            .eq("role", "teacher")
            .limit(1)
            .execute()
            .data
        )
        if not rows:
            raise NotFoundError("Teacher not found.")
