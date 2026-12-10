from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status

from app.api.deps import get_admin_class_service, get_class_service
from app.schemas.classes import (
    ClassCreate,
    ClassOut,
    ClassPage,
    ClassUpdate,
    TeacherAssignment,
    TeacherClassAssignment,
)
from app.schemas.common import COMMON_ERRORS, PageParams
from app.schemas.students import StudentPage
from app.services.classes import ClassService

router = APIRouter(prefix="/classes", tags=["Classes"], responses=COMMON_ERRORS)


@router.get("", response_model=ClassPage, summary="List classes")
def list_classes(
    search: str | None = Query(None, max_length=100, description="Matches class name or section"),
    academic_year: str | None = Query(None, max_length=9, description="For example 2026-2027"),
    page: PageParams = Depends(),
    service: ClassService = Depends(get_class_service),
) -> ClassPage:
    items, total = service.list(search=search, academic_year=academic_year, page=page)
    return ClassPage(items=items, total=total, page=page.page, page_size=page.page_size)


@router.post(
    "",
    response_model=ClassOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a class",
)
def create_class(
    payload: ClassCreate, service: ClassService = Depends(get_admin_class_service)
) -> ClassOut:
    return service.create(payload)


@router.get("/{class_id}", response_model=ClassOut, summary="Get one class")
def get_class(class_id: UUID, service: ClassService = Depends(get_class_service)) -> ClassOut:
    return service.get(class_id)


@router.patch("/{class_id}", response_model=ClassOut, summary="Edit a class")
def update_class(
    class_id: UUID,
    payload: ClassUpdate,
    service: ClassService = Depends(get_admin_class_service),
) -> ClassOut:
    return service.update(class_id, payload.model_dump(exclude_unset=True))


@router.delete(
    "/{class_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a class (its students are unassigned, not deleted)",
)
def delete_class(
    class_id: UUID, service: ClassService = Depends(get_admin_class_service)
) -> Response:
    service.delete(class_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{class_id}/students", response_model=StudentPage, summary="Students in a class")
def class_students(
    class_id: UUID,
    page: PageParams = Depends(),
    service: ClassService = Depends(get_class_service),
) -> StudentPage:
    items, total = service.students(class_id, page)
    return StudentPage(items=items, total=total, page=page.page, page_size=page.page_size)


@router.put(
    "/{class_id}/teachers",
    response_model=ClassOut,
    summary="Replace the teachers assigned to a class",
)
def set_class_teachers(
    class_id: UUID,
    payload: TeacherAssignment,
    service: ClassService = Depends(get_admin_class_service),
) -> ClassOut:
    return service.set_teachers(class_id, payload)


teachers_router = APIRouter(prefix="/teachers", tags=["Classes"], responses=COMMON_ERRORS)


@teachers_router.get(
    "/{teacher_id}/classes",
    response_model=list[ClassOut],
    summary="Classes assigned to a teacher",
)
def teacher_classes(
    teacher_id: UUID, service: ClassService = Depends(get_admin_class_service)
) -> list[ClassOut]:
    return [service.get(class_id) for class_id in service.class_ids_for_teacher(teacher_id)]


@teachers_router.put(
    "/{teacher_id}/classes",
    response_model=list[ClassOut],
    summary="Replace the classes assigned to a teacher",
)
def set_teacher_classes(
    teacher_id: UUID,
    payload: TeacherClassAssignment,
    service: ClassService = Depends(get_admin_class_service),
) -> list[ClassOut]:
    return service.set_classes_for_teacher(teacher_id, payload)
