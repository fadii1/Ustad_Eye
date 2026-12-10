"""Risk API: baseline metadata, recalculation, scoping, history and honesty."""

from __future__ import annotations

import uuid

from ustaad_ml.baseline import BASELINE_CONFIG, BASELINE_MODEL_VERSION

from tests.integration.conftest import bearer

BASELINE_ID = "b0000000-0000-4000-8000-000000000001"


class TestModel:
    def test_model_endpoint_is_explicitly_a_baseline(self, client, world):
        response = client.get("/api/v1/risk/model", headers=bearer(world.admin_a))
        assert response.status_code == 200
        body = response.json()
        assert body["version"] == BASELINE_MODEL_VERSION
        assert body["model_type"] == "baseline_rules"
        assert body["trained_on"] == "none"
        assert body["is_active"] is True
        assert body["metrics"] is None
        assert body["n_train"] == 0
        assert body["config"]["weights"] == BASELINE_CONFIG["weights"]
        assert "accuracy" not in body["config"]
        assert "not values learned" in body["config"]["description"]

    def test_model_needs_login_and_role(self, client, world):
        assert client.get("/api/v1/risk/model").status_code == 401
        assert client.get("/api/v1/risk/model", headers=bearer(world.teacher_1)).status_code == 200


class TestRecalculate:
    def test_teacher_recalculates_assigned_student(self, client, db, world):
        response = client.post(
            f"/api/v1/risk/students/{world.student_1}/recalculate", headers=bearer(world.teacher_1)
        )
        assert response.status_code == 201, response.text
        body = response.json()
        assert body["student_id"] == str(world.student_1)
        assert body["model_version"] == BASELINE_MODEL_VERSION
        assert body["model_type"] == "baseline_rules"
        assert body["trained_on"] == "none"
        assert body["model_metrics"] is None
        assert body["risk_level"] in {"low", "medium", "high"}
        assert 0 <= body["risk_score"] <= 1
        assert body["data_sufficiency"] == "ok"
        assert body["features"]["as_of_date"] == world.today.isoformat()
        assert body["explanation"]
        assert all(factor["message"] for factor in body["explanation"])

        stored = db.execute(
            "select model_id, created_by, risk_level from public.risk_predictions where id = %s", [body["id"]]
        ).fetchone()
        assert stored["model_id"] == uuid.UUID(BASELINE_ID)
        assert stored["created_by"] == world.teacher_1
        assert stored["risk_level"] == body["risk_level"]

    def test_recalculation_is_deterministic_and_appends_history(self, client, world):
        first = client.post(
            f"/api/v1/risk/students/{world.student_1}/recalculate", headers=bearer(world.admin_a)
        ).json()
        second = client.post(
            f"/api/v1/risk/students/{world.student_1}/recalculate", headers=bearer(world.admin_a)
        ).json()
        assert first["risk_level"] == second["risk_level"]
        assert first["risk_score"] == second["risk_score"]
        assert first["explanation"] == second["explanation"]
        assert first["id"] != second["id"]

        detail = client.get(
            f"/api/v1/risk/students/{world.student_1}", headers=bearer(world.admin_a)
        ).json()
        assert detail["latest"]["id"] == second["id"]
        assert len(detail["history"]) == 2

    def test_limited_data_is_explicit(self, client, world):
        response = client.post(
            f"/api/v1/risk/students/{world.student_unassigned}/recalculate", headers=bearer(world.admin_a)
        ).json()
        assert response["data_sufficiency"] == "limited"
        assert set(response["features"]["missing_indicators"]) == {"attendance", "academic", "fees"}
        messages = " ".join(factor["message"] for factor in response["explanation"])
        assert "not enough records" in messages
        assert "Missing information is not treated as good news" in messages

    def test_high_risk_from_real_signals_and_explanation(self, client, db, world):
        from datetime import timedelta

        # Five absent days in a row, low scores, and three overdue months.
        db.execute("delete from public.attendance_records where student_id = %s", [world.student_1])
        for offset in range(5):
            db.execute(
                "insert into public.attendance_records (student_id, attendance_date, status, recorded_by) "
                "values (%s, %s, 'absent', %s) on conflict (student_id, attendance_date) do update set status = 'absent'",
                [world.student_1, world.today - timedelta(days=offset), world.teacher_1],
            )
        db.execute(
            "insert into public.academic_records "
            "(student_id, subject, assessment_type, title, score, max_score, assessed_on, recorded_by) "
            "values (%s, 'Math', 'test', 'Low test', 20, 100, %s, %s)",
            [world.student_1, world.today, world.teacher_1],
        )
        for months_ago in (1, 2, 3):
            month = world.today.replace(day=1)
            for _ in range(months_ago):
                month = (month.replace(day=1) - timedelta(days=1)).replace(day=1)
            db.execute(
                "insert into public.fee_records "
                "(student_id, fee_month, amount_due, amount_paid, due_date, recorded_by) "
                "values (%s, %s, 1000, 0, %s, %s) on conflict (student_id, fee_month) do nothing",
                [world.student_1, month, world.today - timedelta(days=10), world.teacher_1],
            )

        body = client.post(
            f"/api/v1/risk/students/{world.student_1}/recalculate", headers=bearer(world.teacher_1)
        ).json()
        assert body["risk_level"] == "high"
        messages = " ".join(factor["message"] for factor in body["explanation"])
        assert "5 recorded school days in a row" in messages
        assert "Low test" not in messages  # features aggregate, not raw assessment titles
        assert "below 40%" in messages
        assert "3 fee month(s) are overdue" in messages

    def test_teacher_cannot_recalculate_other_class_or_school(self, client, world):
        assert client.post(
            f"/api/v1/risk/students/{world.student_2}/recalculate", headers=bearer(world.teacher_1)
        ).status_code == 404
        assert client.post(
            f"/api/v1/risk/students/{world.student_b}/recalculate", headers=bearer(world.teacher_1)
        ).status_code == 404
        assert client.post(
            f"/api/v1/risk/students/{world.student_1}/recalculate", headers=bearer(world.admin_b)
        ).status_code == 404
        assert client.post(
            f"/api/v1/risk/students/{uuid.uuid4()}/recalculate", headers=bearer(world.admin_a)
        ).status_code == 404

    def test_batch_recalculation_is_scoped(self, client, db, world):
        teacher = client.post("/api/v1/risk/recalculate", headers=bearer(world.teacher_1)).json()
        assert teacher["processed"] == 1  # only the assigned class
        admin = client.post("/api/v1/risk/recalculate", headers=bearer(world.admin_a)).json()
        assert admin["processed"] == 3  # active students in school A only
        assert admin["model_version"] == BASELINE_MODEL_VERSION
        assert admin["low"] + admin["medium"] + admin["high"] == 3
        assert admin["limited"] == 1  # unassigned student has no records
        other = client.post("/api/v1/risk/recalculate", headers=bearer(world.admin_b)).json()
        assert other["processed"] == 1
        count = db.execute("select count(*) as n from public.risk_predictions").fetchone()["n"]
        assert count == 5

    def test_batch_requires_login(self, client, world):
        assert client.post("/api/v1/risk/recalculate").status_code == 401


class TestRiskReads:
    def test_unanalysed_students_are_listed_with_null_risk(self, client, world):
        body = client.get("/api/v1/risk/students", headers=bearer(world.admin_a)).json()
        assert body["total"] == 3
        assert all(item["risk_level"] is None for item in body["items"])
        assert body["items"][0]["prediction_id"] is None

    def test_list_is_scoped_and_filterable(self, client, world):
        client.post(f"/api/v1/risk/students/{world.student_1}/recalculate", headers=bearer(world.admin_a))
        body = client.get("/api/v1/risk/students", headers=bearer(world.teacher_1)).json()
        assert body["total"] == 1
        assert body["items"][0]["full_name"] == "Ali Hassan"
        assert body["items"][0]["risk_level"] is not None
        assert body["items"][0]["model_version"] == BASELINE_MODEL_VERSION

        assert client.get(
            "/api/v1/risk/students?risk_level=unanalysed", headers=bearer(world.admin_a)
        ).json()["total"] == 2
        level = body["items"][0]["risk_level"]
        assert client.get(
            f"/api/v1/risk/students?risk_level={level}", headers=bearer(world.admin_a)
        ).json()["total"] == 1
        assert client.get(
            f"/api/v1/risk/students?class_id={world.class_a1}", headers=bearer(world.admin_a)
        ).json()["total"] == 1
        assert client.get(
            "/api/v1/risk/students?search=bina", headers=bearer(world.admin_a)
        ).json()["total"] == 1
        assert client.get(
            "/api/v1/risk/students?student_status=active", headers=bearer(world.admin_a)
        ).json()["total"] == 3
        assert client.get(
            "/api/v1/risk/students?risk_level=bogus", headers=bearer(world.admin_a)
        ).status_code == 422

    def test_summary_counts(self, client, world):
        empty = client.get("/api/v1/risk/summary", headers=bearer(world.admin_a)).json()
        assert empty == {"total": 3, "low": 0, "medium": 0, "high": 0, "limited": 0, "unanalysed": 3}
        client.post(f"/api/v1/risk/students/{world.student_1}/recalculate", headers=bearer(world.admin_a))
        summary = client.get("/api/v1/risk/summary", headers=bearer(world.admin_a)).json()
        assert summary["total"] == 3
        assert summary["unanalysed"] == 2
        assert summary["low"] + summary["medium"] + summary["high"] == 1
        teacher = client.get("/api/v1/risk/summary", headers=bearer(world.teacher_1)).json()
        assert teacher["total"] == 1
        assert teacher["unanalysed"] == 0

    def test_search_cannot_inject_filters(self, client, world):
        for hostile in ["x),or(risk_level.eq.high", 'a"b', "a,b", "(", "%"]:
            response = client.get(
                "/api/v1/risk/students", params={"search": hostile}, headers=bearer(world.admin_a)
            )
            assert response.status_code == 200, hostile

    def test_student_detail_scope_and_history(self, client, world):
        client.post(f"/api/v1/risk/students/{world.student_1}/recalculate", headers=bearer(world.admin_a))
        detail = client.get(
            f"/api/v1/risk/students/{world.student_1}", headers=bearer(world.teacher_1)
        ).json()
        assert detail["full_name"] == "Ali Hassan"
        assert detail["class_label"] == "Grade 8 / A"
        assert detail["latest"]["risk_level"] in {"low", "medium", "high"}
        assert detail["history"]
        assert detail["model"]["version"] == BASELINE_MODEL_VERSION

        assert client.get(
            f"/api/v1/risk/students/{world.student_2}", headers=bearer(world.teacher_1)
        ).status_code == 404
        assert client.get(
            f"/api/v1/risk/students/{world.student_1}", headers=bearer(world.admin_b)
        ).status_code == 404
        assert client.get(
            f"/api/v1/risk/students/{uuid.uuid4()}", headers=bearer(world.admin_a)
        ).status_code == 404

    def test_detail_without_prediction_is_honest(self, client, world):
        detail = client.get(
            f"/api/v1/risk/students/{world.student_1}", headers=bearer(world.admin_a)
        ).json()
        assert detail["latest"] is None
        assert detail["history"] == []
        assert detail["model"]["model_type"] == "baseline_rules"

    def test_class_label_without_section_is_not_null(self, client, world):
        body = client.get("/api/v1/risk/students", headers=bearer(world.admin_a)).json()
        row = next(item for item in body["items"] if item["full_name"] == "Bina Tariq")
        assert row["class_label"] == "Grade 9"
