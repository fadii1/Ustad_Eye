"""Daily attendance.

Reading and writing happen as the caller, so RLS limits teachers to students in
their assigned classes. A class roll call is saved with an upsert: one row per
student per day, so re-saving a day corrects it instead of duplicating it.
"""

from __future__ import annotations

from datetime import date
from typing import Any
from uuid import UUID

from postgrest import SyncPostgrestClient

from app.core.errors import NotFoundError, UnprocessableError
from app.schemas.academic import (
    AttendanceBulk,
    AttendanceHistory,
    AttendanceRecordOut,
    AttendanceRoll,
    AttendanceRollItem,
    AttendanceSummary,
    AttendanceUpdate,
)
from app.services.record_helpers import (
    apply_date_range,
    attendance_percentage,
    class_label_for,
    ensure_date_range,
    require_class,
    require_student,
)

ATTENDANCE_COLUMNS = "id,student_id,attendance_date,status,remarks,recorded_by,created_at,updated_at"


def row_to_attendance(row: dict[str, Any]) -> AttendanceRecordOut:
    return AttendanceRecordOut.model_validate(row)


def summarise(rows: list[dict[str, Any]], total: int) -> AttendanceSummary:
    counts = {"present": 0, "absent": 0, "late": 0, "excused": 0}
    for row in rows:
        counts[row["status"]] += 1
    return AttendanceSummary(
        **counts,
        recorded=len(rows),
        total=total,
        percentage=attendance_percentage(counts["present"], counts["late"], counts["absent"]),
    )


class AttendanceService:
    def __init__(self, db: SyncPostgrestClient, *, actor_id: UUID) -> None:
        self._db = db
        self._actor_id = actor_id

    def roll(self, class_id: UUID, attendance_date: date) -> AttendanceRoll:
        class_row = require_class(self._db, class_id)
        students = (
            self._db.from_("students")
            .select("id,full_name,roll_number")
            .eq("class_id", str(class_id))
            .eq("status", "active")
            .order("full_name")
            .limit(500)
            .execute()
            .data
        )
        records = (
            self._db.from_("attendance_records")
            .select(ATTENDANCE_COLUMNS)
            .in_("student_id", [s["id"] for s in students] or ["00000000-0000-0000-0000-000000000000"])
            .eq("attendance_date", attendance_date.isoformat())
            .execute()
            .data
        )
        by_student = {record["student_id"]: record for record in records}
        items = [
            AttendanceRollItem(
                student_id=student["id"],
                full_name=student["full_name"],
                roll_number=student["roll_number"],
                status=by_student.get(student["id"], {}).get("status"),
                remarks=by_student.get(student["id"], {}).get("remarks"),
                record_id=by_student.get(student["id"], {}).get("id"),
            )
            for student in students
        ]
        return AttendanceRoll(
            class_id=class_id,
            class_label=class_label_for(class_row),
            attendance_date=attendance_date,
            items=items,
            summary=summarise(records, total=len(students)),
        )

    def save_bulk(self, payload: AttendanceBulk) -> AttendanceRoll:
        require_class(self._db, payload.class_id)
        student_ids = {entry.student_id for entry in payload.entries}
        rows = (
            self._db.from_("students")
            .select("id")
            .eq("class_id", str(payload.class_id))
            .eq("status", "active")
            .in_("id", [str(s) for s in student_ids])
            .execute()
            .data
        )
        if len(rows) != len(student_ids):
            raise UnprocessableError(
                "Every student must belong to this class.", code="student_not_in_class"
            )

        payload_rows = [
            {
                "student_id": str(entry.student_id),
                "attendance_date": payload.attendance_date.isoformat(),
                "status": entry.status,
                "remarks": entry.remarks,
                "recorded_by": str(self._actor_id),
            }
            for entry in payload.entries
        ]
        self._db.from_("attendance_records").upsert(
            payload_rows, on_conflict="student_id,attendance_date"
        ).execute()
        return self.roll(payload.class_id, payload.attendance_date)

    def update(self, record_id: UUID, payload: AttendanceUpdate) -> AttendanceRecordOut:
        rows = (
            self._db.from_("attendance_records")
            .select(ATTENDANCE_COLUMNS)
            .eq("id", str(record_id))
            .limit(1)
            .execute()
            .data
        )
        if not rows:
            raise NotFoundError("Attendance record not found.")
        changes = payload.model_dump(exclude_unset=True)
        changes["recorded_by"] = str(self._actor_id)
        self._db.from_("attendance_records").update(changes).eq("id", str(record_id)).execute()
        updated = (
            self._db.from_("attendance_records")
            .select(ATTENDANCE_COLUMNS)
            .eq("id", str(record_id))
            .limit(1)
            .execute()
            .data
        )
        return row_to_attendance(updated[0])

    def delete(self, record_id: UUID) -> None:
        rows = (
            self._db.from_("attendance_records")
            .select("id")
            .eq("id", str(record_id))
            .limit(1)
            .execute()
            .data
        )
        if not rows:
            raise NotFoundError("Attendance record not found.")
        self._db.from_("attendance_records").delete().eq("id", str(record_id)).execute()

    def history(
        self, student_id: UUID, *, from_: date | None, to: date | None
    ) -> AttendanceHistory:
        ensure_date_range(from_, to)
        require_student(self._db, student_id)
        query = (
            self._db.from_("attendance_records")
            .select(ATTENDANCE_COLUMNS)
            .eq("student_id", str(student_id))
        )
        query = apply_date_range(query, "attendance_date", from_, to)
        rows = query.order("attendance_date", desc=True).limit(2000).execute().data
        return AttendanceHistory(
            student_id=student_id,
            from_date=from_,
            to_date=to,
            summary=summarise(rows, total=len(rows)),
            items=[row_to_attendance(row) for row in rows],
        )
