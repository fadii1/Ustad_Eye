from __future__ import annotations

from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from app.api.deps import get_academic_service, get_attendance_service, get_fee_service
from app.schemas.academic import AcademicHistory, AttendanceHistory, FeeHistory
from app.schemas.common import COMMON_ERRORS
from app.services.academic import AcademicService
from app.services.attendance import AttendanceService
from app.services.fees import FeeService

router = APIRouter(prefix="/students", tags=["Student records"], responses=COMMON_ERRORS)


@router.get("/{student_id}/attendance", response_model=AttendanceHistory, summary="Attendance history")
def attendance_history(
    student_id: UUID,
    from_: date | None = Query(None, alias="from"),
    to: date | None = Query(None),
    service: AttendanceService = Depends(get_attendance_service),
) -> AttendanceHistory:
    return service.history(student_id, from_=from_, to=to)


@router.get(
    "/{student_id}/academic-records", response_model=AcademicHistory, summary="Quiz and test history"
)
def academic_history(
    student_id: UUID,
    from_: date | None = Query(None, alias="from"),
    to: date | None = Query(None),
    service: AcademicService = Depends(get_academic_service),
) -> AcademicHistory:
    return service.history(student_id, from_=from_, to=to)


@router.get("/{student_id}/fees", response_model=FeeHistory, summary="Fee history")
def fee_history(
    student_id: UUID, service: FeeService = Depends(get_fee_service)
) -> FeeHistory:
    return service.history(student_id)
