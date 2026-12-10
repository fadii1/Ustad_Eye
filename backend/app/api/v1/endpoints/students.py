from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status

from app.api.deps import get_admin_student_service, get_student_service
from app.schemas.common import COMMON_ERRORS, PageParams
from app.schemas.students import (
    StudentClassChange,
    StudentCreate,
    StudentOut,
    StudentOverview,
    StudentPage,
    StudentStatus,
    StudentStatusChange,
    StudentUpdate,
)
from app.services.students import StudentService

router = APIRouter(prefix="/students", tags=["Students"], responses=COMMON_ERRORS)


@router.get("", response_model=StudentPage, summary="Search and filter students")
def list_students(
    search: str | None = Query(None, max_length=100, description="Matches name or roll number"),
    class_id: UUID | None = Query(None, description="Only students in this class"),
    status: StudentStatus | None = Query(None, description="Active, dropped out, etc."),
    unassigned: bool = Query(False, description="Only students with no class"),
    page: PageParams = Depends(),
    service: StudentService = Depends(get_student_service),
) -> StudentPage:
    items, total = service.list(
        search=search, class_id=class_id, status=status, unassigned=unassigned, page=page
    )
    return StudentPage(items=items, total=total, page=page.page, page_size=page.page_size)


@router.post(
    "",
    response_model=StudentOut,
    status_code=status.HTTP_201_CREATED,
    summary="Add a student (admin)",
)
def create_student(
    payload: StudentCreate, service: StudentService = Depends(get_admin_student_service)
) -> StudentOut:
    return service.create(payload)


@router.get("/{student_id}", response_model=StudentOut, summary="Get one student")
def get_student(
    student_id: UUID, service: StudentService = Depends(get_student_service)
) -> StudentOut:
    return service.get(student_id)


@router.get(
    "/{student_id}/overview",
    response_model=StudentOverview,
    summary="Student profile data for the profile page",
)
def student_overview(
    student_id: UUID, service: StudentService = Depends(get_student_service)
) -> StudentOverview:
    return service.overview(student_id)


@router.patch("/{student_id}", response_model=StudentOut, summary="Update a student (admin)")
def update_student(
    student_id: UUID,
    payload: StudentUpdate,
    service: StudentService = Depends(get_admin_student_service),
) -> StudentOut:
    return service.update(student_id, payload)


@router.patch(
    "/{student_id}/class",
    response_model=StudentOut,
    summary="Assign or remove a student's class (admin)",
)
def assign_student_class(
    student_id: UUID,
    payload: StudentClassChange,
    service: StudentService = Depends(get_admin_student_service),
) -> StudentOut:
    return service.assign_class(student_id, payload)


@router.patch(
    "/{student_id}/status",
    response_model=StudentOut,
    summary="Change a student's status (admin)",
)
def change_student_status(
    student_id: UUID,
    payload: StudentStatusChange,
    service: StudentService = Depends(get_admin_student_service),
) -> StudentOut:
    return service.change_status(student_id, payload)


@router.delete(
    "/{student_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a student record (admin)",
)
def delete_student(
    student_id: UUID, service: StudentService = Depends(get_admin_student_service)
) -> Response:
    service.delete(student_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
