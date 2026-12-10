"""Fee records.

Status is derived, not typed: a fee is paid when amount_paid >= amount_due,
overdue when the due date has passed, and pending otherwise. Reads use the
fee_records_current view, so a fee becomes overdue automatically as days pass.
"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any
from uuid import UUID

from postgrest import SyncPostgrestClient

from app.core.errors import NotFoundError, UnprocessableError
from app.db.pagination import fetch_page
from app.schemas.academic import (
    BulkResult,
    FeeBulk,
    FeeCreate,
    FeeHistory,
    FeeOut,
    FeeSummary,
    FeeUpdate,
)
from app.schemas.common import PageParams
from app.services.record_helpers import class_student_ids, require_class, require_student, student_labels

FEE_COLUMNS = (
    "id,student_id,fee_month,amount_due,amount_paid,balance,due_date,status,paid_on,"
    "recorded_by,created_at,updated_at"
)


def row_to_fee(row: dict[str, Any], labels: dict[str, tuple[str, str | None]] | None = None) -> FeeOut:
    name = class_label = None
    if labels and row["student_id"] in labels:
        name, class_label = labels[row["student_id"]]
    return FeeOut(**row, student_name=name, class_label=class_label)


def _month_start(value: date) -> date:
    return value.replace(day=1)


class FeeService:
    def __init__(self, db: SyncPostgrestClient, *, actor_id: UUID) -> None:
        self._db = db
        self._actor_id = actor_id

    def list(
        self,
        *,
        student_id: UUID | None,
        class_id: UUID | None,
        status: str | None,
        fee_month: date | None,
        page: PageParams,
    ) -> tuple[list[FeeOut], int]:
        ids = None
        if class_id:
            ids = class_student_ids(self._db, class_id, active_only=False)
            if not ids:
                return [], 0

        def build_query():
            query = self._db.from_("fee_records_current").select(FEE_COLUMNS, count="exact")  # type: ignore[arg-type]
            if student_id:
                query = query.eq("student_id", str(student_id))
            if ids is not None:
                query = query.in_("student_id", [str(i) for i in ids])
            if status:
                query = query.eq("status", status)
            if fee_month:
                query = query.eq("fee_month", _month_start(fee_month).isoformat())
            return query.order("fee_month", desc=True).order("created_at", desc=True)

        rows, total = fetch_page(build_query, page)
        labels = student_labels(self._db, [UUID(row["student_id"]) for row in rows])
        return [row_to_fee(row, labels) for row in rows], total

    def create(self, payload: FeeCreate) -> FeeOut:
        require_student(self._db, payload.student_id)
        data = {
            "student_id": str(payload.student_id),
            "fee_month": _month_start(payload.fee_month).isoformat(),
            "amount_due": payload.amount_due,
            "amount_paid": payload.amount_paid,
            "due_date": payload.due_date.isoformat(),
            "recorded_by": str(self._actor_id),
        }
        row = self._db.from_("fee_records").insert(data).execute().data[0]
        return self.get(UUID(row["id"]))

    def create_bulk(self, payload: FeeBulk) -> BulkResult:
        require_class(self._db, payload.class_id)
        student_ids = class_student_ids(self._db, payload.class_id)
        if not student_ids:
            return BulkResult(saved=0, skipped=0)
        month = _month_start(payload.fee_month)
        existing = (
            self._db.from_("fee_records")
            .select("student_id")
            .eq("fee_month", month.isoformat())
            .in_("student_id", [str(s) for s in student_ids])
            .execute()
            .data
        )
        already = {row["student_id"] for row in existing}
        rows = [
            {
                "student_id": str(student_id),
                "fee_month": month.isoformat(),
                "amount_due": payload.amount_due,
                "amount_paid": 0,
                "due_date": payload.due_date.isoformat(),
                "recorded_by": str(self._actor_id),
            }
            for student_id in student_ids
            if str(student_id) not in already
        ]
        if rows:
            self._db.from_("fee_records").insert(rows).execute()
        return BulkResult(saved=len(rows), skipped=len(student_ids) - len(rows))

    def get(self, record_id: UUID) -> FeeOut:
        rows = (
            self._db.from_("fee_records_current")
            .select(FEE_COLUMNS)
            .eq("id", str(record_id))
            .limit(1)
            .execute()
            .data
        )
        if not rows:
            raise NotFoundError("Fee record not found.")
        labels = student_labels(self._db, [UUID(rows[0]["student_id"])])
        return row_to_fee(rows[0], labels)

    def update(self, record_id: UUID, payload: FeeUpdate) -> FeeOut:
        rows = (
            self._db.from_("fee_records")
            .select("id,student_id,amount_due,amount_paid,due_date,paid_on")
            .eq("id", str(record_id))
            .limit(1)
            .execute()
            .data
        )
        if not rows:
            raise NotFoundError("Fee record not found.")
        current = rows[0]
        changes = payload.model_dump(exclude_unset=True)
        status = changes.pop("status", None)

        amount_due = float(changes.get("amount_due", current["amount_due"]))
        amount_paid = float(changes.get("amount_paid", current["amount_paid"]))
        due_date = changes.get("due_date")
        due_date = date.fromisoformat(current["due_date"]) if due_date is None else due_date

        today = date.today()
        if status == "paid":
            amount_paid = amount_due
            due_date = due_date or today
        elif status in {"pending", "overdue"}:
            amount_paid = 0
            if due_date is None:
                due_date = today
            if status == "pending" and due_date < today:
                due_date = today
            elif status == "overdue" and due_date >= today:
                due_date = today - timedelta(days=1)

        if amount_paid > amount_due:
            raise UnprocessableError(
                "Amount paid cannot be more than the amount due.", code="paid_above_due"
            )
        if "paid_on" in changes and changes["paid_on"] and changes["paid_on"] > today:
            raise UnprocessableError("The payment date cannot be in the future.", code="future_payment_date")

        updates = {
            "amount_due": amount_due,
            "amount_paid": amount_paid,
            "due_date": due_date.isoformat(),
            "recorded_by": str(self._actor_id),
        }
        if "paid_on" in changes:
            updates["paid_on"] = changes["paid_on"].isoformat() if changes["paid_on"] else None
        self._db.from_("fee_records").update(updates).eq("id", str(record_id)).execute()
        return self.get(record_id)

    def delete(self, record_id: UUID) -> None:
        rows = (
            self._db.from_("fee_records")
            .select("id")
            .eq("id", str(record_id))
            .limit(1)
            .execute()
            .data
        )
        if not rows:
            raise NotFoundError("Fee record not found.")
        self._db.from_("fee_records").delete().eq("id", str(record_id)).execute()

    def history(self, student_id: UUID) -> FeeHistory:
        require_student(self._db, student_id)
        rows = (
            self._db.from_("fee_records_current")
            .select(FEE_COLUMNS)
            .eq("student_id", str(student_id))
            .order("fee_month", desc=True)
            .limit(500)
            .execute()
            .data
        )
        labels = student_labels(self._db, [student_id])
        items = [row_to_fee(row, labels) for row in rows]
        counts = {"paid": 0, "pending": 0, "overdue": 0}
        for item in items:
            counts[item.status] += 1
        total_due = sum(item.amount_due for item in items)
        total_paid = sum(item.amount_paid for item in items)
        return FeeHistory(
            student_id=student_id,
            summary=FeeSummary(
                **counts,
                total_due=round(total_due, 2),
                total_paid=round(total_paid, 2),
                balance=round(total_due - total_paid, 2),
            ),
            items=items,
        )
