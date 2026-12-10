"""Attendance endpoints: class roll call, corrections and history."""

from __future__ import annotations

from datetime import timedelta

import pytest

from tests.integration.conftest import bearer


def roll_url(class_id, day):
    return f"/api/v1/attendance?class_id={class_id}&attendance_date={day.isoformat()}"


class TestRoll:
    def test_requires_login(self, client, world):
        assert client.get(roll_url(world.class_a1, world.today)).status_code == 401

    def test_admin_sees_class_roster_and_summary(self, client, world):
        response = client.get(roll_url(world.class_a1, world.today), headers=bearer(world.admin_a))
        assert response.status_code == 200
        body = response.json()
        assert body["class_label"] == "Grade 8 / A"
        assert body["attendance_date"] == world.today.isoformat()
        assert [item["full_name"] for item in body["items"]] == ["Ali Hassan"]
        ali = body["items"][0]
        assert ali["status"] == "present"
        assert ali["record_id"] == str(world.attendance_1)
        assert body["summary"] == {
            "present": 1, "absent": 0, "late": 0, "excused": 0,
            "recorded": 1, "total": 1, "percentage": 100.0,
        }

    def test_unmarked_day_has_no_status_and_no_percentage(self, client, world):
        body = client.get(roll_url(world.class_a1, world.today - timedelta(days=1)), headers=bearer(world.admin_a)).json()
        assert body["items"][0]["status"] is None
        assert body["items"][0]["record_id"] is None
        assert body["summary"]["percentage"] is None
        assert body["summary"]["recorded"] == 0

    def test_teacher_sees_only_assigned_class(self, client, world):
        assert client.get(roll_url(world.class_a1, world.today), headers=bearer(world.teacher_1)).status_code == 200
        assert client.get(roll_url(world.class_a2, world.today), headers=bearer(world.teacher_1)).status_code == 404
        assert client.get(roll_url(world.class_b1, world.today), headers=bearer(world.teacher_1)).status_code == 404
        assert client.get(roll_url(world.class_a1, world.today), headers=bearer(world.teacher_2)).status_code == 404

    def test_other_school_class_is_404(self, client, world):
        assert client.get(roll_url(world.class_b1, world.today), headers=bearer(world.admin_a)).status_code == 404
        assert client.get(roll_url(world.class_b1, world.today), headers=bearer(world.admin_b)).status_code == 200

    def test_future_date_is_rejected(self, client, world):
        response = client.get(roll_url(world.class_a1, world.today + timedelta(days=1)), headers=bearer(world.admin_a))
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "invalid_date"


class TestSaveRoll:
    def payload(self, world, **overrides):
        body = {
            "class_id": str(world.class_a1),
            "attendance_date": world.today.isoformat(),
            "entries": [{"student_id": str(world.student_1), "status": "absent", "remarks": "Sick"}],
        }
        return {**body, **overrides}

    def test_teacher_saves_and_corrects_a_day(self, client, db, world):
        response = client.put(
            "/api/v1/attendance", json=self.payload(world), headers=bearer(world.teacher_1)
        )
        assert response.status_code == 200
        body = response.json()
        assert body["items"][0]["status"] == "absent"
        assert body["items"][0]["remarks"] == "Sick"
        assert body["summary"]["absent"] == 1
        assert body["summary"]["percentage"] == 0.0

        # Saving the same day again updates the same row instead of adding one.
        response = client.put(
            "/api/v1/attendance",
            json=self.payload(world, entries=[{"student_id": str(world.student_1), "status": "late"}]),
            headers=bearer(world.teacher_1),
        )
        assert response.json()["items"][0]["status"] == "late"
        assert response.json()["summary"]["late"] == 1
        assert response.json()["summary"]["percentage"] == 100.0
        count = db.execute(
            "select count(*) as n from public.attendance_records where student_id = %s and attendance_date = %s",
            [world.student_1, world.today],
        ).fetchone()["n"]
        assert count == 1
        recorded_by = db.execute(
            "select recorded_by from public.attendance_records where student_id = %s", [world.student_1]
        ).fetchone()["recorded_by"]
        assert recorded_by == world.teacher_1

    def test_admin_can_save_any_class_in_school(self, client, world):
        response = client.put(
            "/api/v1/attendance",
            json={
                "class_id": str(world.class_a2),
                "attendance_date": world.today.isoformat(),
                "entries": [{"student_id": str(world.student_2), "status": "excused", "remarks": "Family function"}],
            },
            headers=bearer(world.admin_a),
        )
        assert response.status_code == 200
        assert response.json()["summary"]["excused"] == 1
        assert response.json()["summary"]["percentage"] is None

    def test_student_must_belong_to_the_class(self, client, world):
        response = client.put(
            "/api/v1/attendance",
            json=self.payload(
                world, entries=[{"student_id": str(world.student_2), "status": "present"}]
            ),
            headers=bearer(world.teacher_1),
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "student_not_in_class"

    def test_other_school_class_or_student_is_rejected(self, client, world):
        response = client.put(
            "/api/v1/attendance",
            json=self.payload(world, class_id=str(world.class_b1)),
            headers=bearer(world.teacher_1),
        )
        assert response.status_code == 404
        response = client.put(
            "/api/v1/attendance",
            json=self.payload(world, entries=[{"student_id": str(world.student_b), "status": "present"}]),
            headers=bearer(world.admin_a),
        )
        assert response.status_code == 422

    def test_duplicate_entries_for_one_student_are_rejected(self, client, world):
        response = client.put(
            "/api/v1/attendance",
            json=self.payload(
                world,
                entries=[
                    {"student_id": str(world.student_1), "status": "present"},
                    {"student_id": str(world.student_1), "status": "absent"},
                ],
            ),
            headers=bearer(world.teacher_1),
        )
        assert response.status_code == 422

    @pytest.mark.parametrize(
        "bad",
        [
            {"status": "sick"},
            {"status": "present", "remarks": "x" * 501},
        ],
    )
    def test_validation(self, client, world, bad):
        response = client.put(
            "/api/v1/attendance",
            json=self.payload(world, entries=[{"student_id": str(world.student_1), **bad}]),
            headers=bearer(world.teacher_1),
        )
        assert response.status_code == 422

    def test_future_attendance_is_rejected(self, client, world):
        response = client.put(
            "/api/v1/attendance",
            json=self.payload(world, attendance_date=(world.today + timedelta(days=1)).isoformat()),
            headers=bearer(world.teacher_1),
        )
        assert response.status_code == 422

    def test_empty_entries_are_rejected(self, client, world):
        response = client.put(
            "/api/v1/attendance",
            json=self.payload(world, entries=[]),
            headers=bearer(world.teacher_1),
        )
        assert response.status_code == 422


class TestUpdateAndDelete:
    def test_teacher_corrects_a_record(self, client, db, world):
        response = client.patch(
            f"/api/v1/attendance/{world.attendance_1}",
            json={"status": "absent", "remarks": "Called home"},
            headers=bearer(world.teacher_1),
        )
        assert response.status_code == 200
        body = response.json()
        assert (body["status"], body["remarks"]) == ("absent", "Called home")
        assert body["recorded_by"] == str(world.teacher_1)

    def test_record_outside_scope_is_404(self, client, world):
        assert client.patch(
            f"/api/v1/attendance/{world.attendance_2}", json={"status": "present"}, headers=bearer(world.teacher_1)
        ).status_code == 404
        assert client.patch(
            f"/api/v1/attendance/{world.attendance_1}", json={"status": "present"}, headers=bearer(world.admin_b)
        ).status_code == 404

    def test_invalid_updates(self, client, world):
        for bad in ({}, {"status": None}, {"status": "sick"}):
            response = client.patch(
                f"/api/v1/attendance/{world.attendance_1}", json=bad, headers=bearer(world.teacher_1)
            )
            assert response.status_code == 422, bad

    def test_only_admin_can_delete(self, client, db, world):
        assert client.delete(f"/api/v1/attendance/{world.attendance_1}", headers=bearer(world.teacher_1)).status_code == 403
        assert client.delete(f"/api/v1/attendance/{world.attendance_1}", headers=bearer(world.admin_a)).status_code == 204
        assert db.execute(
            "select count(*) as n from public.attendance_records where id = %s", [world.attendance_1]
        ).fetchone()["n"] == 0

    def test_other_school_admin_cannot_delete(self, client, world):
        assert client.delete(
            f"/api/v1/attendance/{world.attendance_1}", headers=bearer(world.admin_b)
        ).status_code == 404


class TestHistory:
    def test_history_with_summary(self, client, world):
        body = client.get(
            f"/api/v1/students/{world.student_1}/attendance", headers=bearer(world.teacher_1)
        ).json()
        assert [item["status"] for item in body["items"]] == ["present"]
        assert body["summary"]["percentage"] == 100.0
        assert body["summary"]["recorded"] == 1

    def test_history_date_filters(self, client, world):
        today = world.today.isoformat()
        body = client.get(
            f"/api/v1/students/{world.student_1}/attendance?from={today}&to={today}",
            headers=bearer(world.admin_a),
        ).json()
        assert len(body["items"]) == 1
        response = client.get(
            f"/api/v1/students/{world.student_1}/attendance?from={world.today.isoformat()}&to={(world.today - timedelta(days=1)).isoformat()}",
            headers=bearer(world.admin_a),
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "invalid_date_range"

    def test_history_scope(self, client, world):
        assert client.get(
            f"/api/v1/students/{world.student_2}/attendance", headers=bearer(world.teacher_1)
        ).status_code == 404
        assert client.get(
            f"/api/v1/students/{world.student_b}/attendance", headers=bearer(world.admin_a)
        ).status_code == 404
        assert client.get(
            f"/api/v1/students/{world.student_b}/attendance", headers=bearer(world.admin_b)
        ).status_code == 200

    def test_late_counts_as_present_in_history(self, client, world):
        client.put(
            "/api/v1/attendance",
            json={
                "class_id": str(world.class_a2),
                "attendance_date": (world.today - timedelta(days=1)).isoformat(),
                "entries": [{"student_id": str(world.student_2), "status": "absent"}],
            },
            headers=bearer(world.admin_a),
        )
        body = client.get(
            f"/api/v1/students/{world.student_2}/attendance", headers=bearer(world.admin_a)
        ).json()
        assert body["summary"]["late"] == 1
        assert body["summary"]["absent"] == 1
        assert body["summary"]["percentage"] == 50.0
