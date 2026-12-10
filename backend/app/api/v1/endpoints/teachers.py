from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Query, status

from app.api.deps import get_teacher_service
from app.schemas.common import COMMON_ERRORS, Page, PageParams
from app.schemas.teachers import (
    PasswordResetRequest,
    PasswordResetResult,
    TeacherCreate,
    TeacherCreated,
    TeacherOut,
    TeacherUpdate,
)
from app.services.teachers import TeacherService

router = APIRouter(prefix="/teachers", tags=["Teachers (admin)"], responses=COMMON_ERRORS)


@router.get("", response_model=Page[TeacherOut], summary="List teachers in my school")
def list_teachers(
    search: str | None = Query(None, max_length=100, description="Matches name or email"),
    is_active: bool | None = Query(None, description="Filter by account status"),
    page: PageParams = Depends(),
    service: TeacherService = Depends(get_teacher_service),
) -> Page[TeacherOut]:
    items, total = service.list(search=search, is_active=is_active, page=page)
    return Page[TeacherOut](items=items, total=total, page=page.page, page_size=page.page_size)


@router.post(
    "",
    response_model=TeacherCreated,
    status_code=status.HTTP_201_CREATED,
    summary="Create a teacher account",
    responses={409: {"description": "Email already registered"}},
)
def create_teacher(
    payload: TeacherCreate, service: TeacherService = Depends(get_teacher_service)
) -> TeacherCreated:
    return service.create(payload)


@router.get("/{teacher_id}", response_model=TeacherOut, summary="Get one teacher")
def get_teacher(
    teacher_id: UUID, service: TeacherService = Depends(get_teacher_service)
) -> TeacherOut:
    return service.get(teacher_id)


@router.patch("/{teacher_id}", response_model=TeacherOut, summary="Edit or (de)activate a teacher")
def update_teacher(
    teacher_id: UUID,
    payload: TeacherUpdate,
    service: TeacherService = Depends(get_teacher_service),
) -> TeacherOut:
    return service.update(teacher_id, payload)


@router.post(
    "/{teacher_id}/password-reset",
    response_model=PasswordResetResult,
    summary="Reset a teacher's password",
)
def reset_teacher_password(
    teacher_id: UUID,
    payload: PasswordResetRequest,
    service: TeacherService = Depends(get_teacher_service),
) -> PasswordResetResult:
    return service.reset_password(teacher_id, payload.mode)
