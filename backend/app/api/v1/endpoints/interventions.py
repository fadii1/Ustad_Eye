from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Query

from app.api.deps import get_intervention_service
from app.schemas.common import COMMON_ERRORS, PageParams
from app.schemas.interventions import (
    InterventionOut,
    InterventionPage,
    InterventionSet,
    InterventionStatus,
)
from app.services.interventions import InterventionService

router = APIRouter(prefix="/interventions", tags=["Interventions"], responses=COMMON_ERRORS)


@router.get("", response_model=InterventionPage, summary="List recorded follow-up actions")
def list_interventions(
    student_id: UUID | None = Query(None),
    status_filter: InterventionStatus | None = Query(None, alias="status"),
    page: PageParams = Depends(),
    service: InterventionService = Depends(get_intervention_service),
) -> InterventionPage:
    items, total = service.list(student_id=student_id, status=status_filter, page=page)
    return InterventionPage(items=items, total=total, page=page.page, page_size=page.page_size)


@router.put("", response_model=InterventionOut, summary="Set the status of the case for one prediction")
def set_intervention(
    payload: InterventionSet,
    service: InterventionService = Depends(get_intervention_service),
) -> InterventionOut:
    return service.set(payload)
