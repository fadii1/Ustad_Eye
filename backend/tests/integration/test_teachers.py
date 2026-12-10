"""Teacher account management (administrator only), through the real stack."""

from __future__ import annotations

import re
import uuid

from app.core.errors import UpstreamError
from tests.integration.conftest import bearer

TEMP_PASSWORD = re.compile(r"^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$")


def profile(db, user_id):
    return db.execute("select * from public.profiles where id = %s", [user_id]).fetchone()


class TestListing:
    def test_admin_sees_only_teachers_of_their_own_school(self, client, world):
        response = client.get("/api/v1/teachers", headers=bearer(world.admin_a))
        assert response.status_code == 200
        body = response.json()
        names = [t["full_name"] for t in body["items"]]
        # Sorted by name. Excludes admins and the other school's teacher.
        assert names == ["Bilal Ahmed", "Sana Malik", "Zara Khan"]
        assert body["total"] == 3
        assert (body["page"], body["page_size"]) == (1, 20)

    def test_each_admin_gets_a_different_school(self, client, world):
        body = client.get("/api/v1/teachers", headers=bearer(world.admin_b)).json()
        assert [t["full_name"] for t in body["items"]] == ["Omar Farooq"]

    def test_listing_exposes_only_expected_fields(self, client, world):
        item = client.get("/api/v1/teachers", headers=bearer(world.admin_a)).json()["items"][1]
        assert set(item) == {"id", "email", "full_name", "phone", "is_active", "must_change_password", "created_at"}
        assert item["full_name"] == "Sana Malik"
        assert item["phone"] == "+92 300 1111111"

    def test_search_by_name_ignores_case(self, client, world):
        body = client.get("/api/v1/teachers?search=sANa", headers=bearer(world.admin_a)).json()
        assert [t["full_name"] for t in body["items"]] == ["Sana Malik"]

    def test_search_by_email(self, client, world):
        body = client.get("/api/v1/teachers?search=bilal@", headers=bearer(world.admin_a)).json()
        assert [t["full_name"] for t in body["items"]] == ["Bilal Ahmed"]

    def test_search_never_crosses_schools(self, client, world):
        body = client.get("/api/v1/teachers?search=omar", headers=bearer(world.admin_a)).json()
        assert body["items"] == []
        assert body["total"] == 0

    def test_search_text_cannot_inject_filters(self, client, world):
        """A comma or bracket must be treated as text, not as extra filter syntax."""
        for hostile in ["x),role.eq.admin", 'a"b', "a,b", "(", "\\", "*", "%"]:
            response = client.get("/api/v1/teachers", params={"search": hostile}, headers=bearer(world.admin_a))
            assert response.status_code == 200, hostile
            assert all(t["full_name"] != "Admin Alpha" for t in response.json()["items"]), hostile

    def test_filter_by_status(self, client, world):
        inactive = client.get("/api/v1/teachers?is_active=false", headers=bearer(world.admin_a)).json()
        active = client.get("/api/v1/teachers?is_active=true", headers=bearer(world.admin_a)).json()
        assert [t["full_name"] for t in inactive["items"]] == ["Zara Khan"]
        assert [t["full_name"] for t in active["items"]] == ["Bilal Ahmed", "Sana Malik"]

    def test_pagination(self, client, world):
        first = client.get("/api/v1/teachers?page=1&page_size=2", headers=bearer(world.admin_a)).json()
        second = client.get("/api/v1/teachers?page=2&page_size=2", headers=bearer(world.admin_a)).json()
        assert [t["full_name"] for t in first["items"]] == ["Bilal Ahmed", "Sana Malik"]
        assert [t["full_name"] for t in second["items"]] == ["Zara Khan"]
        assert first["total"] == second["total"] == 3

    def test_page_beyond_the_end_is_empty(self, client, world):
        response = client.get("/api/v1/teachers?page=9&page_size=2", headers=bearer(world.admin_a))
        assert response.status_code == 200
        body = response.json()
        assert body["items"] == []
        assert body["total"] == 3  # the UI can still say "3 teachers, none on this page"

    def test_empty_search_result_on_a_later_page(self, client, world):
        response = client.get("/api/v1/teachers?search=nobody&page=3", headers=bearer(world.admin_a))
        assert response.status_code == 200
        assert response.json()["total"] == 0

    def test_bad_paging_values_are_rejected(self, client, world):
        for query in ("page=0", "page_size=0", "page_size=101", "page=abc"):
            response = client.get(f"/api/v1/teachers?{query}", headers=bearer(world.admin_a))
            assert response.status_code == 422, query


class TestReadOne:
    def test_get_teacher(self, client, world):
        response = client.get(f"/api/v1/teachers/{world.teacher_1}", headers=bearer(world.admin_a))
        assert response.status_code == 200
        assert response.json()["email"] == "sana@example.com"

    def test_other_schools_teacher_is_404_not_403(self, client, world):
        """404 avoids confirming that the id exists in another school."""
        response = client.get(f"/api/v1/teachers/{world.teacher_b}", headers=bearer(world.admin_a))
        assert response.status_code == 404

    def test_administrators_are_not_listed_as_teachers(self, client, world):
        assert client.get(f"/api/v1/teachers/{world.admin_a}", headers=bearer(world.admin_a)).status_code == 404

    def test_unknown_id_is_404(self, client, world):
        assert client.get(f"/api/v1/teachers/{uuid.uuid4()}", headers=bearer(world.admin_a)).status_code == 404

    def test_malformed_id_is_422(self, client, world):
        assert client.get("/api/v1/teachers/not-a-uuid", headers=bearer(world.admin_a)).status_code == 422


class TestCreate:
    payload = {"email": "New.Teacher@Example.com", "full_name": "  Hina Raza ", "phone": "0300 5551234"}

    def test_temporary_password_flow(self, client, db, world, fake_auth):
        response = client.post("/api/v1/teachers", json=self.payload, headers=bearer(world.admin_a))
        assert response.status_code == 201
        body = response.json()

        assert TEMP_PASSWORD.match(body["temporary_password"])
        assert body["email"] == "new.teacher@example.com"
        assert body["full_name"] == "Hina Raza"
        assert body["must_change_password"] is True
        assert body["is_active"] is True

        # The auth account was created with exactly the password we returned.
        created = fake_auth.created[0]
        assert created["password"] == body["temporary_password"]
        assert created["email"] == "new.teacher@example.com"

        # The profile belongs to the administrator's school, with the teacher role.
        row = profile(db, body["id"])
        assert row["role"] == "teacher"
        assert row["school_id"] == world.school_a
        assert row["must_change_password"] is True

    def test_the_password_is_shown_only_once(self, client, world):
        created = client.post("/api/v1/teachers", json=self.payload, headers=bearer(world.admin_a)).json()
        fetched = client.get(f"/api/v1/teachers/{created['id']}", headers=bearer(world.admin_a)).json()
        assert "temporary_password" not in fetched
        listed = client.get("/api/v1/teachers", headers=bearer(world.admin_a)).text
        assert created["temporary_password"] not in listed

    def test_invite_flow(self, client, world, fake_auth):
        response = client.post(
            "/api/v1/teachers", json={**self.payload, "onboarding": "invite"}, headers=bearer(world.admin_a)
        )
        assert response.status_code == 201
        assert response.json()["temporary_password"] is None
        assert fake_auth.created == []
        assert fake_auth.invited[0]["redirect_to"] == "http://localhost:5173/set-password"

    def test_teacher_is_created_in_the_callers_school_only(self, client, db, world):
        body = client.post("/api/v1/teachers", json=self.payload, headers=bearer(world.admin_b)).json()
        assert profile(db, body["id"])["school_id"] == world.school_b

    def test_school_and_role_cannot_be_chosen_by_the_caller(self, client, world):
        for extra in ({"role": "admin"}, {"school_id": str(uuid.uuid4())}, {"is_active": False}):
            response = client.post(
                "/api/v1/teachers", json={**self.payload, **extra}, headers=bearer(world.admin_a)
            )
            assert response.status_code == 422, extra

    def test_duplicate_email_is_409(self, client, world):
        response = client.post(
            "/api/v1/teachers",
            json={"email": "SANA@example.com", "full_name": "Another Sana"},
            headers=bearer(world.admin_a),
        )
        assert response.status_code == 409
        assert response.json()["error"]["code"] == "conflict"

    def test_failed_profile_insert_removes_the_login(self, client, db, world, fake_auth):
        """If the profile cannot be saved, no orphan login may remain."""
        fake_auth.force_user_id = world.teacher_2  # the profile id already exists -> insert fails
        response = client.post("/api/v1/teachers", json=self.payload, headers=bearer(world.admin_a))
        assert response.status_code == 409
        assert fake_auth.deleted == [world.teacher_2]
        assert profile(db, world.teacher_2)["full_name"] == "Bilal Ahmed"  # untouched

    def test_validation_errors_are_reported_per_field(self, client, world):
        response = client.post(
            "/api/v1/teachers",
            json={"email": "nope", "full_name": "x", "phone": "abc"},
            headers=bearer(world.admin_a),
        )
        assert response.status_code == 422
        fields = {d["field"] for d in response.json()["error"]["details"]}
        assert {"email", "full_name", "phone"} <= fields
        assert "nope" not in response.text

    def test_blank_phone_is_stored_as_null(self, client, db, world):
        body = client.post(
            "/api/v1/teachers", json={**self.payload, "phone": "   "}, headers=bearer(world.admin_a)
        ).json()
        assert profile(db, body["id"])["phone"] is None


class TestUpdate:
    def test_edit_name_and_phone(self, client, db, world):
        response = client.patch(
            f"/api/v1/teachers/{world.teacher_1}",
            json={"full_name": "Sana M. Malik", "phone": "+92 321 7654321"},
            headers=bearer(world.admin_a),
        )
        assert response.status_code == 200
        row = profile(db, world.teacher_1)
        assert (row["full_name"], row["phone"]) == ("Sana M. Malik", "+92 321 7654321")

    def test_only_sent_fields_change(self, client, db, world):
        client.patch(f"/api/v1/teachers/{world.teacher_1}", json={"full_name": "Sana Only"}, headers=bearer(world.admin_a))
        row = profile(db, world.teacher_1)
        assert row["full_name"] == "Sana Only"
        assert row["phone"] == "+92 300 1111111"

    def test_phone_can_be_cleared(self, client, db, world):
        client.patch(f"/api/v1/teachers/{world.teacher_1}", json={"phone": None}, headers=bearer(world.admin_a))
        assert profile(db, world.teacher_1)["phone"] is None

    def test_deactivate_bans_the_login_and_blocks_the_api(self, client, db, world, fake_auth):
        teacher_headers = bearer(world.teacher_1)
        assert client.get("/api/v1/auth/me", headers=teacher_headers).status_code == 200

        response = client.patch(
            f"/api/v1/teachers/{world.teacher_1}", json={"is_active": False}, headers=bearer(world.admin_a)
        )
        assert response.status_code == 200
        assert response.json()["is_active"] is False
        assert fake_auth.bans == [(world.teacher_1, True)]
        # The teacher's still-valid token stops working at once.
        assert client.get("/api/v1/auth/me", headers=teacher_headers).status_code == 403

    def test_reactivate_lifts_the_ban(self, client, world, fake_auth):
        response = client.patch(
            f"/api/v1/teachers/{world.teacher_3}", json={"is_active": True}, headers=bearer(world.admin_a)
        )
        assert response.status_code == 200
        assert fake_auth.bans == [(world.teacher_3, False)]
        assert client.get("/api/v1/auth/me", headers=bearer(world.teacher_3)).status_code == 200

    def test_setting_the_same_status_does_not_touch_auth(self, client, world, fake_auth):
        client.patch(f"/api/v1/teachers/{world.teacher_1}", json={"is_active": True}, headers=bearer(world.admin_a))
        assert fake_auth.bans == []

    def test_if_the_ban_fails_nothing_changes(self, client, db, world, fake_auth):
        fake_auth.fail_ban = UpstreamError("auth down")
        response = client.patch(
            f"/api/v1/teachers/{world.teacher_1}", json={"is_active": False}, headers=bearer(world.admin_a)
        )
        assert response.status_code == 502
        assert profile(db, world.teacher_1)["is_active"] is True

    def test_other_schools_teacher_cannot_be_changed(self, client, db, world, fake_auth):
        response = client.patch(
            f"/api/v1/teachers/{world.teacher_b}", json={"is_active": False}, headers=bearer(world.admin_a)
        )
        assert response.status_code == 404
        assert fake_auth.bans == []
        assert profile(db, world.teacher_b)["is_active"] is True

    def test_administrators_cannot_be_edited_through_this_endpoint(self, client, db, world):
        response = client.patch(
            f"/api/v1/teachers/{world.admin_a}", json={"full_name": "Renamed Admin"}, headers=bearer(world.admin_a)
        )
        assert response.status_code == 404
        assert profile(db, world.admin_a)["full_name"] == "Admin Alpha"

    def test_an_administrator_cannot_deactivate_themselves(self, client, world, fake_auth):
        response = client.patch(
            f"/api/v1/teachers/{world.admin_a}", json={"is_active": False}, headers=bearer(world.admin_a)
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "cannot_change_own_status"
        assert fake_auth.bans == []

    def test_role_and_school_cannot_be_changed(self, client, db, world):
        for body in ({"role": "admin"}, {"school_id": str(uuid.uuid4())}, {"email": "x@example.com"}):
            response = client.patch(f"/api/v1/teachers/{world.teacher_1}", json=body, headers=bearer(world.admin_a))
            assert response.status_code == 422, body
        row = profile(db, world.teacher_1)
        assert (row["role"], row["school_id"], row["email"]) == ("teacher", world.school_a, "sana@example.com")

    def test_empty_or_null_updates_are_rejected(self, client, world):
        for body in ({}, {"full_name": None}, {"is_active": None}, {"full_name": "x"}):
            response = client.patch(f"/api/v1/teachers/{world.teacher_1}", json=body, headers=bearer(world.admin_a))
            assert response.status_code == 422, body


class TestPasswordReset:
    def test_temporary_password(self, client, db, world, fake_auth):
        response = client.post(
            f"/api/v1/teachers/{world.teacher_1}/password-reset",
            json={"mode": "temporary_password"},
            headers=bearer(world.admin_a),
        )
        assert response.status_code == 200
        body = response.json()
        assert TEMP_PASSWORD.match(body["temporary_password"])
        assert fake_auth.passwords == [(world.teacher_1, body["temporary_password"])]
        assert profile(db, world.teacher_1)["must_change_password"] is True

    def test_email_link(self, client, world, fake_auth):
        response = client.post(
            f"/api/v1/teachers/{world.teacher_1}/password-reset",
            json={"mode": "email"},
            headers=bearer(world.admin_a),
        )
        assert response.status_code == 200
        assert response.json() == {"mode": "email", "temporary_password": None}
        assert fake_auth.reset_emails == [
            {"email": "sana@example.com", "redirect_to": "http://localhost:5173/set-password"}
        ]

    def test_defaults_to_a_temporary_password(self, client, world):
        response = client.post(
            f"/api/v1/teachers/{world.teacher_1}/password-reset", json={}, headers=bearer(world.admin_a)
        )
        assert response.json()["mode"] == "temporary_password"

    def test_deactivated_accounts_cannot_be_reset(self, client, world):
        response = client.post(
            f"/api/v1/teachers/{world.teacher_3}/password-reset", json={}, headers=bearer(world.admin_a)
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "account_inactive"

    def test_other_schools_teacher_is_404(self, client, world, fake_auth):
        response = client.post(
            f"/api/v1/teachers/{world.teacher_b}/password-reset", json={}, headers=bearer(world.admin_a)
        )
        assert response.status_code == 404
        assert fake_auth.passwords == []
