from __future__ import annotations

from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status

from app.api.deps import get_fee_service, require_admin
from app.schemas.academic import (
    BulkResult,
    FeeBulk,
    FeeCreate,
    FeeOut,
    FeePage,
    FeeStatus,
    FeeUpdate,
)
from app.schemas.common import COMMON_ERRORS, PageParams
from app.services.fees import FeeService

router = APIRouter(prefix="/fees", tags=["Fees"], responses=COMMON_ERRORS)


@router.get("", response_model=FeePage, summary="List fee records")
def list_fees(
    student_id: UUID | None = Query(None),
    class_id: UUID | None = Query(None),
    status_filter: FeeStatus | None = Query(None, alias="status"),
    fee_month: date | None = Query(None, description="Any date in the month"),
    page: PageParams = Depends(),
    service: FeeService = Depends(get_fee_service),
) -> FeePage:
    items, total = service.list(
        student_id=student_id,
        class_id=class_id,
        status=status_filter,
        fee_month=fee_month,
        page=page,
    )
    return FeePage(items=items, total=total, page=page.page, page_size=page.page_size)


@router.post(
    "",
    response_model=FeeOut,
    status_code=status.HTTP_201_CREATED,
    summary="Add a fee record for one student",
)
def create_fee(
    payload: FeeCreate, service: FeeService = Depends(get_fee_service)
) -> FeeOut:
    return service.create(payload)


@router.post(
    "/bulk",
    response_model=BulkResult,
    status_code=status.HTTP_201_CREATED,
    summary="Create a fee for every active student in a class",
)
def create_bulk(
    payload: FeeBulk, service: FeeService = Depends(get_fee_service)
) -> BulkResult:
    return service.create_bulk(payload)


@router.get("/{record_id}", response_model=FeeOut, summary="Get one fee record")
def get_fee(record_id: UUID, service: FeeService = Depends(get_fee_service)) -> FeeOut:
    return service.get(record_id)


@router.patch("/{record_id}", response_model=FeeOut, summary="Update payment status or amounts")
def update_fee(
    record_id: UUID,
    payload: FeeUpdate,
    service: FeeService = Depends(get_fee_service),
) -> FeeOut:
    return service.update(record_id, payload)


@router.delete(
    "/{record_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a fee record (admin)",
    dependencies=[Depends(require_admin)],
)
def delete_fee(
    record_id: UUID, service: FeeService = Depends(get_fee_service)
) -> Response:
    service.delete(record_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
