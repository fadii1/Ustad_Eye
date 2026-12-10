"""Module 2 student endpoints, including role and school isolation."""

from __future__ import annotations

import uuid

import pytest

from tests.integration.conftest import bearer


def base_payload(**overrides):
    payload = {
        "full_name": "New Student",
        "gender": "male",
        "guardian_name": "New Guardian",
        "guardian_phone": "+92 300 1234567",
        "guardian_email": "Guardian@Example.com",
        "class_id": None,
        "roll_number": "07",
        "date_of_birth": "2013-05-14",
    }
    payload.update(overrides)
    return payload


class TestStudentList:
    def test_admin_sees_all_students_in_own_school(self, client, world):
        body = client.get("/api/v1/students", headers=bearer(world.admin_a)).json()
        assert [s["full_name"] for s in body["items"]] == ["Ali Hassan", "Bina Tariq", "Unassigned Uma"]
        assert body["total"] == 3
        ali = body["items"][0]
        assert ali["class_label"] == "Grade 8 / A"
        assert ali["academic_year"] == "2026-2027"
        assert ali["status"] == "active"
        assert ali["status_changed_on"] is None
        assert ali["guardian_email"] == "HASSAN@example.com"  # existing fixture kept as given
        unassigned = next(s for s in body["items"] if s["full_name"] == "Unassigned Uma")
        assert (unassigned["class_id"], unassigned["class_label"]) == (None, None)

    def test_other_school_sees_only_its_students(self, client, world):
        body = client.get("/api/v1/students", headers=bearer(world.admin_b)).json()
        assert [s["full_name"] for s in body["items"]] == ["Other School Omar"]

    def test_teacher_sees_only_assigned_class_students(self, client, world):
        body = client.get("/api/v1/students", headers=bearer(world.teacher_1)).json()
        assert [s["full_name"] for s in body["items"]] == ["Ali Hassan"]
        assert client.get("/api/v1/students", headers=bearer(world.teacher_2)).json()["items"] == []

    def test_deactivated_teacher_is_blocked(self, client, db, world):
        db.execute("update public.profiles set is_active = false where id = %s", [world.teacher_1])
        assert client.get("/api/v1/students", headers=bearer(world.teacher_1)).status_code == 403

    def test_search_by_name_ignores_case(self, client, world):
        body = client.get("/api/v1/students?search=ali hassan", headers=bearer(world.admin_a)).json()
        assert [s["full_name"] for s in body["items"]] == ["Ali Hassan"]

    def test_search_by_roll_number(self, client, world):
        body = client.get("/api/v1/students?search=02", headers=bearer(world.admin_a)).json()
        assert [s["full_name"] for s in body["items"]] == ["Bina Tariq"]

    def test_search_cannot_inject_filters(self, client, world):
        for hostile in ["x),or(status.eq.dropped_out", 'a"b', "a,b", "(", "%"]:
            response = client.get("/api/v1/students", params={"search": hostile}, headers=bearer(world.admin_a))
            assert response.status_code == 200, hostile

    def test_class_status_and_unassigned_filters(self, client, db, world):
        db.execute("update public.students set status = 'dropped_out' where id = %s", [world.student_2])
        body = client.get(f"/api/v1/students?class_id={world.class_a1}", headers=bearer(world.admin_a)).json()
        assert [s["full_name"] for s in body["items"]] == ["Ali Hassan"]
        body = client.get("/api/v1/students?unassigned=true", headers=bearer(world.admin_a)).json()
        assert [s["full_name"] for s in body["items"]] == ["Unassigned Uma"]
        body = client.get("/api/v1/students?status=dropped_out", headers=bearer(world.admin_a)).json()
        assert [s["full_name"] for s in body["items"]] == ["Bina Tariq"]
        body = client.get("/api/v1/students?status=bogus", headers=bearer(world.admin_a))
        assert body.status_code == 422

    def test_pagination_beyond_the_end(self, client, world):
        body = client.get("/api/v1/students?page=9&page_size=2", headers=bearer(world.admin_a)).json()
        assert body["items"] == []
        assert body["total"] == 3

    def test_teacher_cannot_see_unassigned_students_through_the_filter(self, client, world):
        assert client.get("/api/v1/students?unassigned=true", headers=bearer(world.teacher_1)).json()["items"] == []


class TestStudentReadOne:
    def test_admin_get_and_overview(self, client, world):
        response = client.get(f"/api/v1/students/{world.student_1}", headers=bearer(world.admin_a))
        assert response.status_code == 200
        assert response.json()["full_name"] == "Ali Hassan"

        overview = client.get(f"/api/v1/students/{world.student_1}/overview", headers=bearer(world.admin_a)).json()
        assert overview["teachers"] == [{"id": str(world.teacher_1), "full_name": "Sana Malik"}]
        assert overview["modules"] == {"attendance": True, "academic": True, "fees": True, "risk": False}

    def test_teacher_get_own_and_404_for_others(self, client, world):
        assert client.get(f"/api/v1/students/{world.student_1}", headers=bearer(world.teacher_1)).status_code == 200
        assert client.get(f"/api/v1/students/{world.student_2}", headers=bearer(world.teacher_1)).status_code == 404
        assert client.get(f"/api/v1/students/{world.student_unassigned}", headers=bearer(world.teacher_1)).status_code == 404
        assert client.get(f"/api/v1/students/{world.student_b}", headers=bearer(world.teacher_1)).status_code == 404
        assert client.get(f"/api/v1/students/{world.student_b}", headers=bearer(world.admin_a)).status_code == 404
        assert client.get(f"/api/v1/students/{uuid.uuid4()}", headers=bearer(world.admin_a)).status_code == 404

    def test_overview_of_unassigned_student_has_no_teachers(self, client, world):
        overview = client.get(
            f"/api/v1/students/{world.student_unassigned}/overview", headers=bearer(world.admin_a)
        ).json()
        assert overview["teachers"] == []


class TestStudentCreate:
    def test_create_with_class_and_normalised_values(self, client, db, world):
        response = client.post(
            "/api/v1/students",
            json=base_payload(full_name="  New Student  ", guardian_name=" New Guardian ",
                              class_id=str(world.class_a1)),
            headers=bearer(world.admin_a),
        )
        assert response.status_code == 201, response.text
        body = response.json()
        assert body["full_name"] == "New Student"
        assert body["guardian_email"] == "guardian@example.com"
        assert body["class_label"] == "Grade 8 / A"
        assert body["status"] == "active"
        row = db.execute("select school_id, enrollment_date from public.students where id = %s", [body["id"]]).fetchone()
        assert row["school_id"] == world.school_a
        assert row["enrollment_date"] is not None

    def test_create_without_class(self, client, world):
        response = client.post(
            "/api/v1/students", json=base_payload(class_id=None), headers=bearer(world.admin_a)
        )
        assert response.status_code == 201
        assert response.json()["class_label"] is None

    def test_class_from_another_school_is_rejected(self, client, world):
        response = client.post(
            "/api/v1/students",
            json=base_payload(class_id=str(world.class_b1)),
            headers=bearer(world.admin_a),
        )
        assert response.status_code == 422

    @pytest.mark.parametrize(
        "bad",
        [
            {"full_name": "x"},
            {"full_name": "  "},
            {"gender": "unknown"},
            {"guardian_name": "G"},
            {"guardian_phone": "abc"},
            {"guardian_email": "not-an-email"},
            {"date_of_birth": "2030-01-01"},
            {"date_of_birth": "1900-01-01"},
            {"enrollment_date": "2999-01-01"},
            {"roll_number": "x" * 31},
            {"role": "admin"},
        ],
    )
    def test_validation(self, client, world, bad):
        response = client.post("/api/v1/students", json=base_payload(**bad), headers=bearer(world.admin_a))
        assert response.status_code == 422, bad

    def test_duplicate_roll_number_is_409(self, client, world):
        response = client.post(
            "/api/v1/students", json=base_payload(roll_number=" 01 "), headers=bearer(world.admin_a)
        )
        assert response.status_code == 409

    def test_blank_roll_number_is_treated_as_not_given(self, client, world):
        body = client.post(
            "/api/v1/students", json=base_payload(roll_number="   "), headers=bearer(world.admin_a)
        ).json()
        assert body["roll_number"] is None


class TestStudentUpdate:
    def test_edit_details(self, client, db, world):
        response = client.patch(
            f"/api/v1/students/{world.student_1}",
            json={"full_name": "Ali H.", "guardian_phone": "0300 1234567", "guardian_email": None},
            headers=bearer(world.admin_a),
        )
        assert response.status_code == 200
        body = response.json()
        assert body["full_name"] == "Ali H."
        assert body["guardian_phone"] == "0300 1234567"
        assert body["guardian_email"] is None
        assert body["gender"] == "female"  # unchanged

    @pytest.mark.parametrize(
        "bad",
        [{}, {"full_name": None}, {"gender": None}, {"guardian_phone": "abc"},
         {"date_of_birth": "2025-01-01"}, {"enrollment_date": "2999-01-01"}, {"status": "dropped_out"}],
    )
    def test_invalid_updates(self, client, world, bad):
        response = client.patch(
            f"/api/v1/students/{world.student_1}", json=bad, headers=bearer(world.admin_a)
        )
        assert response.status_code == 422, bad

    def test_other_school_student_is_404(self, client, world):
        assert client.patch(
            f"/api/v1/students/{world.student_b}", json={"full_name": "Hack"}, headers=bearer(world.admin_a)
        ).status_code == 404

    def test_roll_number_can_be_cleared(self, client, world):
        body = client.patch(
            f"/api/v1/students/{world.student_1}", json={"roll_number": "  "}, headers=bearer(world.admin_a)
        ).json()
        assert body["roll_number"] is None


class TestStudentClassAndStatus:
    def test_assign_and_remove_class(self, client, db, world):
        response = client.patch(
            f"/api/v1/students/{world.student_unassigned}/class",
            json={"class_id": str(world.class_a1)}, headers=bearer(world.admin_a),
        )
        assert response.json()["class_label"] == "Grade 8 / A"
        assert client.get("/api/v1/students", headers=bearer(world.teacher_1)).json()["total"] == 2

        response = client.patch(
            f"/api/v1/students/{world.student_unassigned}/class",
            json={"class_id": None}, headers=bearer(world.admin_a),
        )
        assert response.json()["class_label"] is None

    def test_cannot_assign_a_class_from_another_school(self, client, world):
        response = client.patch(
            f"/api/v1/students/{world.student_1}/class",
            json={"class_id": str(world.class_b1)}, headers=bearer(world.admin_a),
        )
        assert response.status_code == 422
        assert client.get(f"/api/v1/students/{world.student_1}", headers=bearer(world.admin_a)).json()["class_id"] == str(world.class_a1)

    def test_status_change_records_date_and_reactivation_clears_it(self, client, world):
        response = client.patch(
            f"/api/v1/students/{world.student_1}/status",
            json={"status": "dropped_out", "status_changed_on": "2026-11-15"},
            headers=bearer(world.admin_a),
        )
        body = response.json()
        assert body["status"] == "dropped_out"
        assert body["status_changed_on"] == "2026-11-15"

        response = client.patch(
            f"/api/v1/students/{world.student_1}/status", json={"status": "active"}, headers=bearer(world.admin_a)
        )
        assert response.json()["status_changed_on"] is None

    def test_status_defaults_to_today_and_cannot_be_in_the_future(self, client, world):
        body = client.patch(
            f"/api/v1/students/{world.student_1}/status", json={"status": "transferred"}, headers=bearer(world.admin_a)
        ).json()
        assert body["status_changed_on"] is not None
        response = client.patch(
            f"/api/v1/students/{world.student_1}/status",
            json={"status": "graduated", "status_changed_on": "2999-01-01"},
            headers=bearer(world.admin_a),
        )
        assert response.status_code == 422

    def test_unknown_status_is_rejected(self, client, world):
        response = client.patch(
            f"/api/v1/students/{world.student_1}/status", json={"status": "expelled"}, headers=bearer(world.admin_a)
        )
        assert response.status_code == 422


class TestStudentDeleteAndRoles:
    def test_delete(self, client, db, world):
        assert client.delete(
            f"/api/v1/students/{world.student_unassigned}", headers=bearer(world.admin_a)
        ).status_code == 204
        assert db.execute("select count(*) as n from public.students where id = %s", [world.student_unassigned]).fetchone()["n"] == 0

    def test_other_school_cannot_delete(self, client, world):
        assert client.delete(f"/api/v1/students/{world.student_b}", headers=bearer(world.admin_a)).status_code == 404

    @pytest.mark.parametrize(
        "method,path,body",
        [
            ("post", "/api/v1/students", {}),
            ("patch", f"/api/v1/students/{uuid.uuid4()}", {"full_name": "Name"}),
            ("patch", f"/api/v1/students/{uuid.uuid4()}/class", {"class_id": None}),
            ("patch", f"/api/v1/students/{uuid.uuid4()}/status", {"status": "active"}),
            ("delete", f"/api/v1/students/{uuid.uuid4()}", None),
        ],
    )
    def test_writes_are_admin_only(self, client, world, method, path, body):
        kwargs = {"json": body} if body is not None else {}
        assert getattr(client, method)(path, **kwargs).status_code == 401
        response = getattr(client, method)(path, headers=bearer(world.teacher_1), **kwargs)
        assert response.status_code == 403

    def test_teacher_can_read_student_list_and_profile_but_not_other_records(self, client, world):
        assert client.get("/api/v1/students", headers=bearer(world.teacher_1)).status_code == 200
        assert client.get(f"/api/v1/students/{world.student_1}", headers=bearer(world.teacher_1)).status_code == 200
        assert client.get(f"/api/v1/students/{world.student_2}", headers=bearer(world.teacher_1)).status_code == 404
