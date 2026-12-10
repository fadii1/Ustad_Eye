from __future__ import annotations

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status

from app.api.deps import get_risk_service
from app.schemas.common import COMMON_ERRORS, PageParams
from app.schemas.risk import (
    RecalculateResult,
    RiskModelOut,
    RiskPredictionOut,
    RiskSummary,
    StudentRiskDetail,
    StudentRiskPage,
)
from app.services.risk import RiskService

router = APIRouter(prefix="/risk", tags=["Dropout risk"], responses=COMMON_ERRORS)

RiskFilter = Literal["low", "medium", "high", "unanalysed"]
StudentStatusFilter = Literal["active", "dropped_out", "transferred", "graduated"]


@router.get("/model", response_model=RiskModelOut, summary="Active risk engine and its real metadata")
def read_model(service: RiskService = Depends(get_risk_service)) -> RiskModelOut:
    return service.model()


@router.get("/summary", response_model=RiskSummary, summary="Risk counts for visible students")
def risk_summary(
    class_id: UUID | None = Query(None),
    student_status: StudentStatusFilter | None = Query(None),
    service: RiskService = Depends(get_risk_service),
) -> RiskSummary:
    return service.summary(class_id=class_id, student_status=student_status)


@router.get("/students", response_model=StudentRiskPage, summary="Students with their latest risk")
def list_students(
    search: str | None = Query(None, max_length=100),
    class_id: UUID | None = Query(None),
    risk_level: RiskFilter | None = Query(None),
    student_status: StudentStatusFilter | None = Query(None),
    page: PageParams = Depends(),
    service: RiskService = Depends(get_risk_service),
) -> StudentRiskPage:
    items, total = service.list(
        search=search,
        class_id=class_id,
        risk_level=risk_level,
        student_status=student_status,
        page=page,
    )
    return StudentRiskPage(items=items, total=total, page=page.page, page_size=page.page_size)


@router.get(
    "/students/{student_id}",
    response_model=StudentRiskDetail,
    summary="Latest risk and prediction history for one student",
)
def get_student_risk(
    student_id: UUID, service: RiskService = Depends(get_risk_service)
) -> StudentRiskDetail:
    return service.get(student_id)


@router.post(
    "/students/{student_id}/recalculate",
    response_model=RiskPredictionOut,
    status_code=status.HTTP_201_CREATED,
    summary="Recalculate risk for one student",
)
def recalculate_student(
    student_id: UUID, service: RiskService = Depends(get_risk_service)
) -> RiskPredictionOut:
    return service.recalculate(student_id)


@router.post(
    "/recalculate",
    response_model=RecalculateResult,
    status_code=status.HTTP_201_CREATED,
    summary="Recalculate every active student visible to the caller",
)
def recalculate_visible(
    service: RiskService = Depends(get_risk_service),
) -> RecalculateResult:
    return service.recalculate_visible()
