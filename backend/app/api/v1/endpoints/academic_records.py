from __future__ import annotations

from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status

from app.api.deps import get_academic_service, require_admin
from app.schemas.academic import (
    AcademicBulk,
    AcademicCreate,
    AcademicPage,
    AcademicRecordOut,
    AcademicUpdate,
    AssessmentType,
    BulkResult,
)
from app.schemas.common import COMMON_ERRORS, PageParams
from app.services.academic import AcademicService

router = APIRouter(prefix="/academic-records", tags=["Quiz and test scores"], responses=COMMON_ERRORS)


@router.get("", response_model=AcademicPage, summary="List quiz and test records")
def list_records(
    student_id: UUID | None = Query(None),
    class_id: UUID | None = Query(None),
    assessment_type: AssessmentType | None = Query(None),
    search: str | None = Query(None, max_length=100, description="Subject or title"),
    from_: date | None = Query(None, alias="from"),
    to: date | None = Query(None),
    page: PageParams = Depends(),
    service: AcademicService = Depends(get_academic_service),
) -> AcademicPage:
    items, total = service.list(
        student_id=student_id,
        class_id=class_id,
        assessment_type=assessment_type,
        search=search,
        from_=from_,
        to=to,
        page=page,
    )
    return AcademicPage(items=items, total=total, page=page.page, page_size=page.page_size)


@router.post(
    "",
    response_model=AcademicRecordOut,
    status_code=status.HTTP_201_CREATED,
    summary="Add one quiz or test score",
)
def create_record(
    payload: AcademicCreate, service: AcademicService = Depends(get_academic_service)
) -> AcademicRecordOut:
    return service.create(payload)


@router.post(
    "/bulk",
    response_model=BulkResult,
    status_code=status.HTTP_201_CREATED,
    summary="Add many scores at once",
)
def create_bulk(
    payload: AcademicBulk, service: AcademicService = Depends(get_academic_service)
) -> BulkResult:
    return service.create_bulk(payload.records)


@router.patch("/{record_id}", response_model=AcademicRecordOut, summary="Correct a score")
def update_record(
    record_id: UUID,
    payload: AcademicUpdate,
    service: AcademicService = Depends(get_academic_service),
) -> AcademicRecordOut:
    return service.update(record_id, payload)


@router.delete(
    "/{record_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a score (admin)",
    dependencies=[Depends(require_admin)],
)
def delete_record(
    record_id: UUID, service: AcademicService = Depends(get_academic_service)
) -> Response:
    service.delete(record_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
