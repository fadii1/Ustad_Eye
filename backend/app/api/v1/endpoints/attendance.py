from __future__ import annotations

from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status

from app.api.deps import get_attendance_service, require_admin
from app.core.errors import UnprocessableError
from app.schemas.academic import (
    AttendanceBulk,
    AttendanceRecordOut,
    AttendanceRoll,
    AttendanceUpdate,
    validate_record_date,
)
from app.schemas.common import COMMON_ERRORS
from app.services.attendance import AttendanceService

router = APIRouter(prefix="/attendance", tags=["Attendance"], responses=COMMON_ERRORS)


def _checked_date(value: date) -> date:
    try:
        return validate_record_date(value, label="Attendance date")
    except ValueError as exc:
        raise UnprocessableError(str(exc), code="invalid_date") from None


@router.get("", response_model=AttendanceRoll, summary="Class roll call for one day")
def get_roll(
    class_id: UUID = Query(...),
    attendance_date: date = Query(..., description="YYYY-MM-DD, not in the future"),
    service: AttendanceService = Depends(get_attendance_service),
) -> AttendanceRoll:
    return service.roll(class_id, _checked_date(attendance_date))


@router.put("", response_model=AttendanceRoll, summary="Save a class roll call (add or correct)")
def save_roll(
    payload: AttendanceBulk, service: AttendanceService = Depends(get_attendance_service)
) -> AttendanceRoll:
    return service.save_bulk(payload)


@router.patch(
    "/{record_id}", response_model=AttendanceRecordOut, summary="Correct one attendance record"
)
def update_record(
    record_id: UUID,
    payload: AttendanceUpdate,
    service: AttendanceService = Depends(get_attendance_service),
) -> AttendanceRecordOut:
    return service.update(record_id, payload)


@router.delete(
    "/{record_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete an attendance record (admin)",
    dependencies=[Depends(require_admin)],
)
def delete_record(
    record_id: UUID, service: AttendanceService = Depends(get_attendance_service)
) -> Response:
    service.delete(record_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
