"""Fee endpoints: status is derived from amount paid and due date."""

from __future__ import annotations

import uuid

import pytest

from tests.integration.conftest import bearer


def payload(world, **overrides):
    body = {
        "student_id": str(world.student_1),
        "fee_month": world.today.replace(day=1).isoformat(),
        "amount_due": 6000,
        "amount_paid": 0,
        "due_date": world.today.isoformat(),
    }
    return {**body, **overrides}


def unique_month(world, offset_months=2):
    year = world.today.year + (world.today.month - 1 + offset_months) // 12
    month = (world.today.month - 1 + offset_months) % 12 + 1
    return world.today.replace(year=year, month=month, day=1)


class TestCreate:
    def test_teacher_creates_a_fee_with_derived_status(self, client, world):
        response = client.post(
            "/api/v1/fees",
            json=payload(
                world,
                fee_month=unique_month(world).isoformat(),
                due_date=world.today.isoformat(),
            ),
            headers=bearer(world.teacher_1),
        )
        assert response.status_code == 201, response.text
        body = response.json()
        # due today is not yet overdue: the rule uses due_date < today.
        assert body["status"] == "pending"
        assert body["fee_month"] == unique_month(world).isoformat()
        assert body["balance"] == 6000.0
        assert body["student_name"] == "Ali Hassan"
        assert body["class_label"] == "Grade 8 / A"

    def test_due_in_the_past_is_overdue(self, client, world):
        from datetime import timedelta

        response = client.post(
            "/api/v1/fees",
            json=payload(
                world,
                fee_month=unique_month(world, 3).isoformat(),
                due_date=(world.today - timedelta(days=1)).isoformat(),
            ),
            headers=bearer(world.teacher_1),
        )
        assert response.json()["status"] == "overdue"

    def test_fully_paid_is_paid(self, client, world):
        response = client.post(
            "/api/v1/fees",
            json=payload(
                world,
                fee_month=unique_month(world, 4).isoformat(),
                amount_due=5000,
                amount_paid=5000,
            ),
            headers=bearer(world.admin_a),
        )
        body = response.json()
        assert body["status"] == "paid"
        assert body["balance"] == 0.0
        assert body["paid_on"] is not None

    def test_month_is_normalised_and_duplicate_month_is_409(self, client, world):
        month = unique_month(world, 5)
        response = client.post(
            "/api/v1/fees",
            json=payload(world, fee_month=month.replace(day=15).isoformat()),
            headers=bearer(world.admin_a),
        )
        assert response.status_code == 201
        assert response.json()["fee_month"] == month.isoformat()
        response = client.post(
            "/api/v1/fees", json=payload(world, fee_month=month.isoformat()), headers=bearer(world.admin_a)
        )
        assert response.status_code == 409

    def test_out_of_scope_student_is_404(self, client, world):
        assert client.post(
            "/api/v1/fees", json=payload(world, student_id=str(world.student_2)), headers=bearer(world.teacher_1)
        ).status_code == 404
        assert client.post(
            "/api/v1/fees", json=payload(world, student_id=str(world.student_b)), headers=bearer(world.admin_a)
        ).status_code == 404

    @pytest.mark.parametrize(
        "bad",
        [
            {"amount_due": -1},
            {"amount_paid": -1},
            {"amount_due": 100, "amount_paid": 101},
            {"student_id": "not-a-uuid"},
        ],
    )
    def test_validation(self, client, world, bad):
        response = client.post(
            "/api/v1/fees", json=payload(world, **bad), headers=bearer(world.admin_a)
        )
        assert response.status_code == 422, bad

    def test_bulk_generate_for_a_class_and_skip_existing(self, client, world):
        month = unique_month(world, 6)
        body = {
            "class_id": str(world.class_a2),
            "fee_month": month.isoformat(),
            "amount_due": 4500,
            "due_date": world.today.isoformat(),
        }
        response = client.post("/api/v1/fees/bulk", json=body, headers=bearer(world.admin_a))
        assert response.status_code == 201
        assert response.json() == {"saved": 1, "skipped": 0}
        # Repeating the same month does not duplicate or overwrite.
        response = client.post("/api/v1/fees/bulk", json=body, headers=bearer(world.admin_a))
        assert response.json() == {"saved": 0, "skipped": 1}

    def test_bulk_class_scope(self, client, world):
        body = {
            "class_id": str(world.class_a1),
            "fee_month": unique_month(world, 7).isoformat(),
            "amount_due": 100,
            "due_date": world.today.isoformat(),
        }
        assert client.post("/api/v1/fees/bulk", json=body, headers=bearer(world.teacher_2)).status_code == 404
        assert client.post("/api/v1/fees/bulk", json=body, headers=bearer(world.teacher_1)).status_code == 201


class TestList:
    def test_admin_sees_own_school(self, client, world):
        body = client.get("/api/v1/fees", headers=bearer(world.admin_a)).json()
        assert body["total"] == 2
        assert {item["status"] for item in body["items"]} == {"paid", "pending"}
        assert client.get("/api/v1/fees", headers=bearer(world.admin_b)).json()["total"] == 0

    def test_teacher_sees_only_assigned_students(self, client, world):
        body = client.get("/api/v1/fees", headers=bearer(world.teacher_1)).json()
        assert [item["student_id"] for item in body["items"]] == [str(world.student_1)]
        assert client.get("/api/v1/fees", headers=bearer(world.teacher_2)).json()["items"] == []

    def test_filters(self, client, world):
        assert client.get("/api/v1/fees?status=paid", headers=bearer(world.admin_a)).json()["total"] == 1
        assert client.get("/api/v1/fees?status=pending", headers=bearer(world.admin_a)).json()["total"] == 1
        assert client.get("/api/v1/fees?status=overdue", headers=bearer(world.admin_a)).json()["total"] == 0
        assert client.get(
            f"/api/v1/fees?class_id={world.class_a1}", headers=bearer(world.admin_a)
        ).json()["total"] == 1
        assert client.get(
            f"/api/v1/fees?student_id={world.student_2}", headers=bearer(world.admin_a)
        ).json()["total"] == 1
        this_month = world.today.replace(day=1).isoformat()
        assert client.get(
            f"/api/v1/fees?fee_month={this_month}", headers=bearer(world.admin_a)
        ).json()["total"] == 1
        assert client.get(
            f"/api/v1/fees?class_id={world.class_b1}", headers=bearer(world.admin_a)
        ).json()["total"] == 0

    def test_get_one_and_scope(self, client, world):
        assert client.get(f"/api/v1/fees/{world.fee_1}", headers=bearer(world.teacher_1)).status_code == 200
        assert client.get(f"/api/v1/fees/{world.fee_2}", headers=bearer(world.teacher_1)).status_code == 404
        assert client.get(f"/api/v1/fees/{world.fee_1}", headers=bearer(world.admin_b)).status_code == 404
        assert client.get(f"/api/v1/fees/{uuid.uuid4()}", headers=bearer(world.admin_a)).status_code == 404


class TestUpdate:
    def test_record_partial_payment(self, client, world):
        response = client.patch(
            f"/api/v1/fees/{world.fee_1}", json={"amount_paid": 2000}, headers=bearer(world.teacher_1)
        )
        assert response.status_code == 200
        body = response.json()
        assert body["amount_paid"] == 2000.0
        assert body["balance"] == 3000.0
        assert body["status"] == "pending"
        assert body["recorded_by"] == str(world.teacher_1)

    def test_mark_paid_shortcut(self, client, world):
        response = client.patch(
            f"/api/v1/fees/{world.fee_1}", json={"status": "paid"}, headers=bearer(world.teacher_1)
        )
        body = response.json()
        assert body["status"] == "paid"
        assert body["amount_paid"] == body["amount_due"] == 5000.0
        assert body["balance"] == 0.0
        assert body["paid_on"] is not None

    def test_mark_overdue_then_pending(self, client, world):
        overdue = client.patch(
            f"/api/v1/fees/{world.fee_1}", json={"status": "overdue"}, headers=bearer(world.admin_a)
        ).json()
        assert overdue["status"] == "overdue"
        pending = client.patch(
            f"/api/v1/fees/{world.fee_1}", json={"status": "pending"}, headers=bearer(world.admin_a)
        ).json()
        assert pending["status"] == "pending"
        assert pending["amount_paid"] == 0.0

    def test_amount_paid_can_be_reset_by_status(self, client, world):
        client.patch(f"/api/v1/fees/{world.fee_1}", json={"amount_paid": 5000}, headers=bearer(world.admin_a))
        body = client.patch(
            f"/api/v1/fees/{world.fee_1}", json={"status": "pending"}, headers=bearer(world.admin_a)
        ).json()
        assert body["amount_paid"] == 0.0
        assert body["status"] == "pending"

    def test_paid_above_due_is_rejected(self, client, world):
        response = client.patch(
            f"/api/v1/fees/{world.fee_1}", json={"amount_paid": 5001}, headers=bearer(world.teacher_1)
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "paid_above_due"
        # Lowering the amount due below an amount already paid is also rejected.
        client.patch(
            f"/api/v1/fees/{world.fee_1}", json={"amount_paid": 2000}, headers=bearer(world.teacher_1)
        )
        response = client.patch(
            f"/api/v1/fees/{world.fee_1}", json={"amount_due": 1000}, headers=bearer(world.teacher_1)
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "paid_above_due"

    def test_future_payment_date_is_rejected(self, client, world):
        from datetime import timedelta

        response = client.patch(
            f"/api/v1/fees/{world.fee_1}",
            json={"paid_on": (world.today + timedelta(days=1)).isoformat()},
            headers=bearer(world.teacher_1),
        )
        assert response.status_code == 422

    def test_out_of_scope_fee_is_404(self, client, world):
        assert client.patch(
            f"/api/v1/fees/{world.fee_2}", json={"amount_paid": 1}, headers=bearer(world.teacher_1)
        ).status_code == 404
        assert client.patch(
            f"/api/v1/fees/{world.fee_1}", json={"amount_paid": 1}, headers=bearer(world.admin_b)
        ).status_code == 404


class TestDeleteAndHistory:
    def test_only_admin_can_delete(self, client, db, world):
        assert client.delete(f"/api/v1/fees/{world.fee_1}", headers=bearer(world.teacher_1)).status_code == 403
        assert client.delete(f"/api/v1/fees/{world.fee_1}", headers=bearer(world.admin_b)).status_code == 404
        assert client.delete(f"/api/v1/fees/{world.fee_1}", headers=bearer(world.admin_a)).status_code == 204
        assert db.execute(
            "select count(*) as n from public.fee_records where id = %s", [world.fee_1]
        ).fetchone()["n"] == 0

    def test_history_and_summary(self, client, world):
        body = client.get(f"/api/v1/students/{world.student_1}/fees", headers=bearer(world.teacher_1)).json()
        assert len(body["items"]) == 1
        assert body["summary"] == {
            "paid": 0, "pending": 1, "overdue": 0,
            "total_due": 5000.0, "total_paid": 0.0, "balance": 5000.0,
        }
        body = client.get(f"/api/v1/students/{world.student_2}/fees", headers=bearer(world.admin_a)).json()
        assert body["summary"]["paid"] == 1
        assert body["summary"]["balance"] == 0.0

    def test_history_scope(self, client, world):
        assert client.get(
            f"/api/v1/students/{world.student_2}/fees", headers=bearer(world.teacher_1)
        ).status_code == 404
        assert client.get(
            f"/api/v1/students/{world.student_b}/fees", headers=bearer(world.admin_a)
        ).status_code == 404
        assert client.get(
            f"/api/v1/students/{world.student_b}/fees", headers=bearer(world.admin_b)
        ).status_code == 200
