"""Quiz and test score endpoints."""

from __future__ import annotations

import uuid

import pytest

from tests.integration.conftest import bearer


def payload(world, **overrides):
    body = {
        "student_id": str(world.student_1),
        "subject": "  Math ",
        "assessment_type": "quiz",
        "title": " Week 2 Quiz ",
        "score": 18,
        "max_score": 20,
        "assessed_on": world.today.isoformat(),
    }
    return {**body, **overrides}


class TestCreate:
    def test_teacher_adds_score_for_assigned_student(self, client, db, world):
        response = client.post("/api/v1/academic-records", json=payload(world), headers=bearer(world.teacher_1))
        assert response.status_code == 201, response.text
        body = response.json()
        assert body["student_name"] == "Ali Hassan"
        assert body["class_label"] == "Grade 8 / A"
        assert body["subject"] == "Math"
        assert body["title"] == "Week 2 Quiz"
        assert body["percentage"] == 90.0
        assert body["recorded_by"] == str(world.teacher_1)
        assert body["score"] == 18.0
        assert db.execute(
            "select count(*) as n from public.academic_records where student_id = %s", [world.student_1]
        ).fetchone()["n"] == 2

    def test_admin_can_add_for_any_student_in_school(self, client, world):
        response = client.post(
            "/api/v1/academic-records",
            json=payload(world, student_id=str(world.student_unassigned)),
            headers=bearer(world.admin_a),
        )
        assert response.status_code == 201
        assert response.json()["class_label"] is None

    def test_unassigned_or_foreign_student_is_404(self, client, world):
        assert client.post(
            "/api/v1/academic-records", json=payload(world, student_id=str(world.student_2)), headers=bearer(world.teacher_1)
        ).status_code == 404
        assert client.post(
            "/api/v1/academic-records", json=payload(world, student_id=str(world.student_b)), headers=bearer(world.admin_a)
        ).status_code == 404
        assert client.post(
            "/api/v1/academic-records", json=payload(world, student_id=str(uuid.uuid4())), headers=bearer(world.admin_a)
        ).status_code == 404

    @pytest.mark.parametrize(
        "bad",
        [
            {"score": 21},
            {"score": -1},
            {"max_score": 0},
            {"assessment_type": "exam"},
            {"subject": "  "},
            {"title": " "},
            {"assessed_on": "2999-01-01"},
            {"assessed_on": "1900-01-01"},
            {"recorded_by": str(uuid.uuid4())},
        ],
    )
    def test_validation(self, client, world, bad):
        response = client.post(
            "/api/v1/academic-records", json=payload(world, **bad), headers=bearer(world.admin_a)
        )
        assert response.status_code == 422, bad

    def test_bulk_creates_records(self, client, db, world):
        response = client.post(
            "/api/v1/academic-records/bulk",
            json={
                "records": [
                    payload(world, title="Quiz A"),
                    payload(world, student_id=str(world.student_2), subject="Science", score=40, max_score=50),
                ]
            },
            headers=bearer(world.admin_a),
        )
        assert response.status_code == 201
        assert response.json() == {"saved": 2, "skipped": 0}
        assert db.execute("select count(*) as n from public.academic_records").fetchone()["n"] == 4

    def test_bulk_rejects_unknown_or_out_of_scope_students_without_inserting(self, client, db, world):
        before = db.execute("select count(*) as n from public.academic_records").fetchone()["n"]
        response = client.post(
            "/api/v1/academic-records/bulk",
            json={"records": [payload(world), payload(world, student_id=str(world.student_2))]},
            headers=bearer(world.teacher_1),
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "student_not_found"
        assert db.execute("select count(*) as n from public.academic_records").fetchone()["n"] == before

    def test_bulk_empty_list_is_rejected(self, client, world):
        response = client.post(
            "/api/v1/academic-records/bulk", json={"records": []}, headers=bearer(world.admin_a)
        )
        assert response.status_code == 422


class TestList:
    def test_admin_sees_own_school_only(self, client, world):
        body = client.get("/api/v1/academic-records", headers=bearer(world.admin_a)).json()
        assert body["total"] == 2
        assert {item["title"] for item in body["items"]} == {"Week 1 Quiz", "Midterm"}
        body = client.get("/api/v1/academic-records", headers=bearer(world.admin_b)).json()
        assert body["total"] == 0

    def test_teacher_sees_only_assigned_students(self, client, world):
        body = client.get("/api/v1/academic-records", headers=bearer(world.teacher_1)).json()
        assert [item["title"] for item in body["items"]] == ["Week 1 Quiz"]
        assert client.get("/api/v1/academic-records", headers=bearer(world.teacher_2)).json()["items"] == []

    def test_filters(self, client, world):
        assert client.get(
            f"/api/v1/academic-records?class_id={world.class_a1}", headers=bearer(world.admin_a)
        ).json()["total"] == 1
        assert client.get(
            f"/api/v1/academic-records?student_id={world.student_2}", headers=bearer(world.admin_a)
        ).json()["total"] == 1
        assert client.get(
            "/api/v1/academic-records?assessment_type=test", headers=bearer(world.admin_a)
        ).json()["total"] == 1
        assert client.get(
            "/api/v1/academic-records?search=mid", headers=bearer(world.admin_a)
        ).json()["total"] == 1
        assert client.get(
            f"/api/v1/academic-records?from={world.today.isoformat()}&to={world.today.isoformat()}",
            headers=bearer(world.admin_a),
        ).json()["total"] == 1
        assert client.get(
            f"/api/v1/academic-records?class_id={world.class_b1}", headers=bearer(world.admin_a)
        ).json()["total"] == 0

    def test_search_cannot_inject_filters(self, client, world):
        for hostile in ["x),or(score.gt.0", 'a"b', "a,b", "(", "%"]:
            response = client.get(
                "/api/v1/academic-records", params={"search": hostile}, headers=bearer(world.admin_a)
            )
            assert response.status_code == 200, hostile


class TestUpdateDelete:
    def test_teacher_corrects_score(self, client, world):
        response = client.patch(
            f"/api/v1/academic-records/{world.academic_1}",
            json={"score": 9, "title": "Week 1 Quiz (corrected)"},
            headers=bearer(world.teacher_1),
        )
        assert response.status_code == 200
        body = response.json()
        assert body["score"] == 9.0
        assert body["max_score"] == 10.0
        assert body["percentage"] == 90.0
        assert body["recorded_by"] == str(world.teacher_1)

    def test_score_cannot_exceed_existing_maximum(self, client, world):
        response = client.patch(
            f"/api/v1/academic-records/{world.academic_1}",
            json={"score": 11},
            headers=bearer(world.teacher_1),
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "score_above_maximum"

    def test_max_and_score_can_be_changed_together(self, client, world):
        response = client.patch(
            f"/api/v1/academic-records/{world.academic_1}",
            json={"max_score": 20, "score": 18},
            headers=bearer(world.teacher_1),
        )
        assert response.status_code == 200
        assert response.json()["percentage"] == 90.0

    def test_out_of_scope_record_is_404(self, client, world):
        assert client.patch(
            f"/api/v1/academic-records/{world.academic_2}", json={"score": 1}, headers=bearer(world.teacher_1)
        ).status_code == 404
        assert client.patch(
            f"/api/v1/academic-records/{world.academic_1}", json={"score": 1}, headers=bearer(world.admin_b)
        ).status_code == 404
        assert client.patch(
            f"/api/v1/academic-records/{uuid.uuid4()}", json={"score": 1}, headers=bearer(world.admin_a)
        ).status_code == 404

    def test_invalid_updates(self, client, world):
        for bad in ({}, {"score": None}, {"assessment_type": "exam"}, {"assessed_on": "2999-01-01"}):
            response = client.patch(
                f"/api/v1/academic-records/{world.academic_1}", json=bad, headers=bearer(world.teacher_1)
            )
            assert response.status_code == 422, bad

    def test_only_admin_can_delete(self, client, db, world):
        assert client.delete(
            f"/api/v1/academic-records/{world.academic_1}", headers=bearer(world.teacher_1)
        ).status_code == 403
        assert client.delete(
            f"/api/v1/academic-records/{world.academic_1}", headers=bearer(world.admin_a)
        ).status_code == 204
        assert db.execute(
            "select count(*) as n from public.academic_records where id = %s", [world.academic_1]
        ).fetchone()["n"] == 0

    def test_other_school_admin_cannot_delete(self, client, world):
        assert client.delete(
            f"/api/v1/academic-records/{world.academic_1}", headers=bearer(world.admin_b)
        ).status_code == 404


class TestHistory:
    def test_history_and_average(self, client, world):
        body = client.get(
            f"/api/v1/students/{world.student_1}/academic-records", headers=bearer(world.teacher_1)
        ).json()
        assert body["summary"]["record_count"] == 1
        assert body["summary"]["average_percentage"] == 80.0
        assert body["summary"]["latest_assessed_on"] == world.today.isoformat()
        assert body["items"][0]["subject"] == "Math"

        body = client.get(
            f"/api/v1/students/{world.student_2}/academic-records", headers=bearer(world.admin_a)
        ).json()
        assert body["summary"]["average_percentage"] == 90.0

    def test_history_scope(self, client, world):
        assert client.get(
            f"/api/v1/students/{world.student_2}/academic-records", headers=bearer(world.teacher_1)
        ).status_code == 404
        assert client.get(
            f"/api/v1/students/{world.student_b}/academic-records", headers=bearer(world.admin_a)
        ).status_code == 404
        assert client.get(
            f"/api/v1/students/{world.student_b}/academic-records", headers=bearer(world.admin_b)
        ).status_code == 200
