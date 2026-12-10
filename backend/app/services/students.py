"""Student records (administrators write, everyone reads within their scope).

Queries use the caller's data client, so PostgreSQL RLS limits rows to the school
and, for teachers, to the classes assigned to them.
"""

from __future__ import annotations

from datetime import date
from typing import Any
from uuid import UUID

from postgrest import SyncPostgrestClient

from app.core.errors import NotFoundError
from app.db.pagination import fetch_page
from app.schemas.classes import ClassTeacherOut
from app.schemas.common import PageParams
from app.schemas.students import (
    StudentClassChange,
    StudentCreate,
    StudentOut,
    StudentOverview,
    StudentStatusChange,
    StudentUpdate,
    to_class_out,
)
from app.services.classes import CLASS_SELECT, row_to_class
from app.services.teachers import quote_filter_value

STUDENT_SELECT = (
    "id,full_name,gender,roll_number,class_id,guardian_name,guardian_phone,guardian_email,"
    "date_of_birth,enrollment_date,status,status_changed_on,created_at,updated_at,"
    "classes(id,name,section,academic_year)"
)


def row_to_student(row: dict[str, Any]) -> StudentOut:
    class_out = to_class_out(row.get("classes"))
    return StudentOut(
        id=row["id"],
        full_name=row["full_name"],
        gender=row["gender"],
        roll_number=row["roll_number"],
        class_id=row["class_id"],
        class_label=class_out.label if class_out else None,
        academic_year=class_out.academic_year if class_out else None,
        guardian_name=row["guardian_name"],
        guardian_phone=row["guardian_phone"],
        guardian_email=row["guardian_email"],
        date_of_birth=row["date_of_birth"],
        enrollment_date=row["enrollment_date"],
        status=row["status"],
        status_changed_on=row["status_changed_on"],
        created_at=row.get("created_at"),
        updated_at=row.get("updated_at"),
    )


class StudentService:
    def __init__(self, db: SyncPostgrestClient, *, school_id: UUID) -> None:
        self._db = db
        self._school_id = school_id

    def list(
        self,
        *,
        search: str | None,
        class_id: UUID | None,
        status: str | None,
        unassigned: bool,
        page: PageParams,
    ) -> tuple[list[StudentOut], int]:
        term = (search or "").strip()
        pattern = quote_filter_value(f"*{term}*") if term else None

        def build_query():
            query = self._db.from_("students").select(STUDENT_SELECT, count="exact")  # type: ignore[arg-type]
            if class_id:
                query = query.eq("class_id", str(class_id))
            if status:
                query = query.eq("status", status)
            if unassigned:
                query = query.is_("class_id", "null")
            if pattern:
                query = query.or_(f"full_name.ilike.{pattern},roll_number.ilike.{pattern}")
            return query.order("full_name")

        rows, total = fetch_page(build_query, page)
        return [row_to_student(row) for row in rows], total

    def get(self, student_id: UUID) -> StudentOut:
        rows = (
            self._db.from_("students")
            .select(STUDENT_SELECT)
            .eq("id", str(student_id))
            .limit(1)
            .execute()
            .data
        )
        if not rows:
            raise NotFoundError("Student not found.")
        return row_to_student(rows[0])

    def overview(self, student_id: UUID) -> StudentOverview:
        base = self.get(student_id).model_dump()
        teachers: list[ClassTeacherOut] = []
        if base["class_id"]:
            class_out = self._class(base["class_id"])
            if class_out:
                teachers = [ClassTeacherOut(id=t.id, full_name=t.full_name) for t in class_out.teachers]
        return StudentOverview(
            **base,
            teachers=teachers,
            # These modules are not built yet. Showing false keeps the UI honest.
            modules={"attendance": True, "academic": True, "fees": True, "risk": False},
        )

    def create(self, payload: StudentCreate) -> StudentOut:
        data = payload.model_dump(exclude_none=True)
        data["school_id"] = str(self._school_id)
        data["full_name"] = payload.full_name
        data["guardian_name"] = payload.guardian_name
        data["guardian_phone"] = payload.guardian_phone
        data["status"] = "active"
        if payload.enrollment_date:
            data["enrollment_date"] = payload.enrollment_date.isoformat()
        data["date_of_birth"] = payload.date_of_birth.isoformat() if payload.date_of_birth else None
        data["class_id"] = str(payload.class_id) if payload.class_id else None
        row = self._db.from_("students").insert(data).execute().data[0]
        return self.get(UUID(row["id"]))

    def update(self, student_id: UUID, payload: StudentUpdate) -> StudentOut:
        self.get(student_id)
        changes = payload.model_dump(exclude_unset=True)
        for date_field in ("date_of_birth", "enrollment_date"):
            if date_field in changes and isinstance(changes[date_field], date):
                changes[date_field] = changes[date_field].isoformat()
        self._db.from_("students").update(changes).eq("id", str(student_id)).execute()
        return self.get(student_id)

    def assign_class(self, student_id: UUID, payload: StudentClassChange) -> StudentOut:
        self.get(student_id)
        class_id = str(payload.class_id) if payload.class_id else None
        self._db.from_("students").update({"class_id": class_id}).eq("id", str(student_id)).execute()
        return self.get(student_id)

    def change_status(self, student_id: UUID, payload: StudentStatusChange) -> StudentOut:
        self.get(student_id)
        changes: dict[str, Any] = {"status": payload.status}
        if payload.status == "active":
            changes["status_changed_on"] = None
        elif payload.status_changed_on:
            changes["status_changed_on"] = payload.status_changed_on.isoformat()
        else:
            changes["status_changed_on"] = date.today().isoformat()
        self._db.from_("students").update(changes).eq("id", str(student_id)).execute()
        return self.get(student_id)

    def delete(self, student_id: UUID) -> None:
        self.get(student_id)
        self._db.from_("students").delete().eq("id", str(student_id)).execute()

    def _class(self, class_id: UUID):
        rows = (
            self._db.from_("classes").select(CLASS_SELECT).eq("id", str(class_id)).limit(1).execute().data
        )
        return row_to_class(rows[0]) if rows else None
