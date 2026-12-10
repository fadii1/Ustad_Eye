"""Module 2 class and teacher-assignment endpoints."""

from __future__ import annotations

import uuid

import pytest

from tests.integration.conftest import bearer


def class_by_label(body, label):
    return next(c for c in body["items"] if c["label"] == label)


class TestClassList:
    def test_admin_sees_all_classes_with_counts_and_teachers(self, client, world):
        response = client.get("/api/v1/classes", headers=bearer(world.admin_a))
        assert response.status_code == 200
        body = response.json()
        assert {c["label"] for c in body["items"]} == {"Grade 8 / A", "Grade 9"}
        assert body["total"] == 2

        grade8 = class_by_label(body, "Grade 8 / A")
        assert grade8["student_count"] == 1
        assert grade8["teachers"] == [{"id": str(world.teacher_1), "full_name": "Sana Malik"}]
        assert grade8["section"] == "A"
        assert grade8["academic_year"] == "2026-2027"
        assert class_by_label(body, "Grade 9")["section"] is None
        assert class_by_label(body, "Grade 9")["teachers"] == []
        assert class_by_label(body, "Grade 9")["student_count"] == 1

    def test_other_school_sees_only_its_own(self, client, world):
        body = client.get("/api/v1/classes", headers=bearer(world.admin_b)).json()
        assert {c["label"] for c in body["items"]} == {"Grade 8 / A"}
        assert body["items"][0]["teachers"] == [{"id": str(world.teacher_b), "full_name": "Omar Farooq"}]

    def test_teacher_sees_only_assigned_classes(self, client, world):
        body = client.get("/api/v1/classes", headers=bearer(world.teacher_1)).json()
        assert {c["label"] for c in body["items"]} == {"Grade 8 / A"}
        body = client.get("/api/v1/classes", headers=bearer(world.teacher_2)).json()
        assert body["items"] == []

    def test_deactivated_teacher_sees_nothing(self, client, db, world):
        db.execute("update public.profiles set is_active = false where id = %s", [world.teacher_1])
        assert client.get("/api/v1/classes", headers=bearer(world.teacher_1)).status_code == 403

    def test_search_and_year_filter(self, client, world):
        body = client.get("/api/v1/classes?search=grade 9", headers=bearer(world.admin_a)).json()
        assert [c["label"] for c in body["items"]] == ["Grade 9"]
        body = client.get("/api/v1/classes?search=section-that-does-not-exist", headers=bearer(world.admin_a)).json()
        assert body["items"] == []
        assert client.get("/api/v1/classes?academic_year=2027-2028", headers=bearer(world.admin_a)).json()["total"] == 0

    def test_search_text_cannot_inject_filters(self, client, world):
        for hostile in ["x),or(id.neq.0", 'a"b', "a,b", "(", "%"]:
            response = client.get("/api/v1/classes", params={"search": hostile}, headers=bearer(world.admin_a))
            assert response.status_code == 200, hostile

    def test_pagination(self, client, world):
        body = client.get("/api/v1/classes?page=9&page_size=1", headers=bearer(world.admin_a)).json()
        assert body["items"] == []
        assert body["total"] == 2

    @pytest.mark.parametrize("method,path,body", [
        ("post", "/api/v1/classes", {"name": "G", "academic_year": "2026-2027"}),
        ("put", f"/api/v1/classes/{uuid.uuid4()}/teachers", {"teacher_ids": []}),
        ("put", f"/api/v1/teachers/{uuid.uuid4()}/classes", {"class_ids": []}),
    ])
    def test_write_endpoints_need_an_admin(self, client, world, method, path, body):
        assert getattr(client, method)(path, json=body).status_code == 401
        response = getattr(client, method)(path, json=body, headers=bearer(world.teacher_1))
        assert response.status_code == 403

    def test_class_not_found_does_not_leak_another_school(self, client, world):
        assert client.get(f"/api/v1/classes/{world.class_b1}", headers=bearer(world.admin_a)).status_code == 404
        assert client.get(f"/api/v1/classes/{world.class_a2}", headers=bearer(world.teacher_1)).status_code == 404
        assert client.get(f"/api/v1/classes/{world.class_b1}", headers=bearer(world.admin_b)).status_code == 200


class TestClassCreateUpdateDelete:
    def test_create(self, client, world):
        response = client.post(
            "/api/v1/classes",
            json={"name": "  Grade 7 ", "section": " B ", "academic_year": "2026-2027"},
            headers=bearer(world.admin_a),
        )
        assert response.status_code == 201, response.text
        body = response.json()
        assert body["label"] == "Grade 7 / B"
        assert body["student_count"] == 0
        assert body["teachers"] == []

    def test_section_is_optional(self, client, world):
        body = client.post(
            "/api/v1/classes", json={"name": "Grade 6", "academic_year": "2026"}, headers=bearer(world.admin_a)
        ).json()
        assert body["label"] == "Grade 6"

    def test_duplicate_is_409(self, client, world):
        response = client.post(
            "/api/v1/classes",
            json={"name": " grade 8 ", "section": "a", "academic_year": "2026-2027"},
            headers=bearer(world.admin_a),
        )
        assert response.status_code == 409

    def test_validation(self, client, world):
        for bad in [
            {"name": "  ", "academic_year": "2026-2027"},
            {"name": "Grade 5", "academic_year": "next year"},
            {"name": "Grade 5"},
            {"name": "Grade 5", "academic_year": "2026-2027", "school_id": str(uuid.uuid4())},
        ]:
            response = client.post("/api/v1/classes", json=bad, headers=bearer(world.admin_a))
            assert response.status_code == 422, bad

    def test_update_and_clear_section(self, client, world):
        response = client.patch(
            f"/api/v1/classes/{world.class_a1}", json={"name": "Grade Eight"}, headers=bearer(world.admin_a)
        )
        assert response.json()["label"] == "Grade Eight / A"
        response = client.patch(
            f"/api/v1/classes/{world.class_a1}", json={"section": None}, headers=bearer(world.admin_a)
        )
        assert response.json()["label"] == "Grade Eight"

    @pytest.mark.parametrize("bad", [{}, {"name": None}, {"academic_year": None}, {"name": "  "}])
    def test_invalid_updates(self, client, world, bad):
        response = client.patch(f"/api/v1/classes/{world.class_a1}", json=bad, headers=bearer(world.admin_a))
        assert response.status_code == 422, bad

    def test_other_school_cannot_be_updated_or_deleted(self, client, world):
        assert client.patch(
            f"/api/v1/classes/{world.class_b1}", json={"name": "Hack"}, headers=bearer(world.admin_a)
        ).status_code == 404
        assert client.delete(f"/api/v1/classes/{world.class_b1}", headers=bearer(world.admin_a)).status_code == 404

    def test_delete_unassigns_students_but_keeps_them(self, client, db, world):
        response = client.delete(f"/api/v1/classes/{world.class_a1}", headers=bearer(world.admin_a))
        assert response.status_code == 204
        row = db.execute("select class_id from public.students where id = %s", [world.student_1]).fetchone()
        assert row["class_id"] is None
        assert client.get(f"/api/v1/classes/{world.class_a1}", headers=bearer(world.admin_a)).status_code == 404
        assert client.get(f"/api/v1/students/{world.student_1}", headers=bearer(world.admin_a)).status_code == 200

    def test_deleting_unknown_class_is_404(self, client, world):
        assert client.delete(f"/api/v1/classes/{uuid.uuid4()}", headers=bearer(world.admin_a)).status_code == 404


class TestClassRoster:
    def test_admin_sees_the_roster(self, client, world):
        body = client.get(f"/api/v1/classes/{world.class_a1}/students", headers=bearer(world.admin_a)).json()
        assert [s["full_name"] for s in body["items"]] == ["Ali Hassan"]
        assert body["items"][0]["class_label"] == "Grade 8 / A"

    def test_teacher_sees_roster_of_assigned_class_only(self, client, world):
        assert client.get(f"/api/v1/classes/{world.class_a1}/students", headers=bearer(world.teacher_1)).status_code == 200
        assert client.get(f"/api/v1/classes/{world.class_a2}/students", headers=bearer(world.teacher_1)).status_code == 404
        assert client.get(f"/api/v1/classes/{world.class_b1}/students", headers=bearer(world.teacher_1)).status_code == 404


class TestTeacherAssignments:
    def test_replace_teachers_on_a_class(self, client, world):
        response = client.put(
            f"/api/v1/classes/{world.class_a2}/teachers",
            json={"teacher_ids": [str(world.teacher_2), str(world.teacher_3)]},
            headers=bearer(world.admin_a),
        )
        assert response.status_code == 200
        assert {t["full_name"] for t in response.json()["teachers"]} == {"Bilal Ahmed", "Zara Khan"}
        # Now the newly assigned teacher can see the class.
        body = client.get("/api/v1/classes", headers=bearer(world.teacher_2)).json()
        assert {c["label"] for c in body["items"]} == {"Grade 9"}

    def test_remove_all_teachers(self, client, world):
        response = client.put(
            f"/api/v1/classes/{world.class_a1}/teachers", json={"teacher_ids": []}, headers=bearer(world.admin_a)
        )
        assert response.json()["teachers"] == []
        assert client.get("/api/v1/classes", headers=bearer(world.teacher_1)).json()["items"] == []

    def test_duplicate_ids_are_harmless(self, client, world):
        response = client.put(
            f"/api/v1/classes/{world.class_a1}/teachers",
            json={"teacher_ids": [str(world.teacher_1), str(world.teacher_1)]},
            headers=bearer(world.admin_a),
        )
        assert len(response.json()["teachers"]) == 1

    @pytest.mark.parametrize("who", [None, "teacher_b", "admin_a"])
    def test_invalid_teacher_ids_are_rejected_without_changing_anything(self, client, world, who):
        teacher_ids = [str(uuid.uuid4())] if who is None else [str(getattr(world, who))]
        response = client.put(
            f"/api/v1/classes/{world.class_a1}/teachers",
            json={"teacher_ids": teacher_ids},
            headers=bearer(world.admin_a),
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "invalid_teachers"
        unchanged = client.get(f"/api/v1/classes/{world.class_a1}", headers=bearer(world.admin_a)).json()
        assert [t["id"] for t in unchanged["teachers"]] == [str(world.teacher_1)]

    def test_teacher_classes_for_a_teacher(self, client, world):
        response = client.put(
            f"/api/v1/teachers/{world.teacher_2}/classes",
            json={"class_ids": [str(world.class_a1), str(world.class_a2)]},
            headers=bearer(world.admin_a),
        )
        assert response.status_code == 200
        assert {c["label"] for c in response.json()} == {"Grade 8 / A", "Grade 9"}
        body = client.get(f"/api/v1/teachers/{world.teacher_2}/classes", headers=bearer(world.admin_a)).json()
        assert {c["label"] for c in body} == {"Grade 8 / A", "Grade 9"}

    def test_class_assignment_replaces_the_whole_list(self, client, world):
        client.put(
            f"/api/v1/teachers/{world.teacher_1}/classes",
            json={"class_ids": [str(world.class_a2)]},
            headers=bearer(world.admin_a),
        )
        body = client.get(f"/api/v1/teachers/{world.teacher_1}/classes", headers=bearer(world.admin_a)).json()
        assert [c["label"] for c in body] == ["Grade 9"]
        assert client.get(f"/api/v1/classes/{world.class_a1}/students", headers=bearer(world.teacher_1)).status_code == 404

    def test_teacher_from_another_school_is_404(self, client, world):
        assert client.put(
            f"/api/v1/teachers/{world.teacher_b}/classes", json={"class_ids": []}, headers=bearer(world.admin_a)
        ).status_code == 404
        assert client.get(
            f"/api/v1/teachers/{world.teacher_b}/classes", headers=bearer(world.admin_a)
        ).status_code == 404

    def test_class_from_another_school_is_rejected(self, client, world):
        response = client.put(
            f"/api/v1/teachers/{world.teacher_2}/classes",
            json={"class_ids": [str(world.class_b1)]},
            headers=bearer(world.admin_a),
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "invalid_classes"
        assert client.get(
            f"/api/v1/teachers/{world.teacher_2}/classes", headers=bearer(world.admin_a)
        ).json() == []

    def test_service_role_can_still_reach_assignments(self, db, world):
        """Backend jobs may read these tables; the table remains RLS protected for users."""
        with db.transaction(force_rollback=True):
            db.execute("set local role service_role")
            assert db.execute("select count(*) as n from public.class_teachers").fetchone()["n"] == 2


def test_openapi_contains_module2_routes(client):
    spec = client.get("/openapi.json").json()
    for path in ["/api/v1/classes", "/api/v1/students", "/api/v1/classes/{class_id}/teachers",
                 "/api/v1/teachers/{teacher_id}/classes"]:
        assert path in spec["paths"], path

