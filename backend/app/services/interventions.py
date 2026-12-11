"""Follow-up cases. A case without a row is open; rows record staff actions."""

from __future__ import annotations

from uuid import UUID

from postgrest import SyncPostgrestClient

from app.db.pagination import fetch_page
from app.schemas.common import PageParams
from app.schemas.interventions import InterventionOut, InterventionSet
from app.services.record_helpers import require_student

COLUMNS = "id,student_id,prediction_id,status,note,recorded_by,created_at,updated_at"


class InterventionService:
    def __init__(self, db: SyncPostgrestClient, *, actor_id: UUID) -> None:
        self._db = db
        self._actor_id = actor_id

    def list(
        self, *, student_id: UUID | None, status: str | None, page: PageParams
    ) -> tuple[list[InterventionOut], int]:
        def build_query():
            query = self._db.from_("interventions").select(COLUMNS, count="exact")  # type: ignore[arg-type]
            if student_id:
                query = query.eq("student_id", str(student_id))
            if status:
                query = query.eq("status", status)
            return query.order("updated_at", desc=True)

        rows, total = fetch_page(build_query, page)
        return [InterventionOut(**row) for row in rows], total

    def set(self, payload: InterventionSet) -> InterventionOut:
        require_student(self._db, payload.student_id)
        data = {
            "student_id": str(payload.student_id),
            "prediction_id": str(payload.prediction_id),
            "status": payload.status,
            "note": payload.note,
            "recorded_by": str(self._actor_id),
        }
        row = (
            self._db.from_("interventions")
            .upsert(data, on_conflict="prediction_id")
            .execute()
            .data[0]
        )
        return InterventionOut(**row)
