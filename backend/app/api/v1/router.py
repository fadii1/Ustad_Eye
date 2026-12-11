from fastapi import APIRouter

from app.api.v1.endpoints import (
    academic_records,
    attendance,
    auth,
    classes,
    fees,
    interventions,
    risk,
    student_records,
    students,
    teachers,
)

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(auth.router)
api_router.include_router(teachers.router)
api_router.include_router(classes.router)
api_router.include_router(classes.teachers_router)
api_router.include_router(students.router)
api_router.include_router(student_records.router)
api_router.include_router(attendance.router)
api_router.include_router(academic_records.router)
api_router.include_router(fees.router)
api_router.include_router(risk.router)
api_router.include_router(interventions.router)
