"""Constraints, grants and Row Level Security for schools and profiles.

These run the real migration against real PostgreSQL and act as each database
role the way PostgREST does, so a policy mistake fails here before it can leak data.
"""

from __future__ import annotations

import time
from types import SimpleNamespace

import psycopg
import pytest
from psycopg import errors

from tests.helpers import acting_as, create_school, create_user


@pytest.fixture
def world(db: psycopg.Connection) -> SimpleNamespace:
    school_a = create_school(db, "School A", "SCHOOL-A")
    school_b = create_school(db, "School B", "SCHOOL-B")
    return SimpleNamespace(
        school_a=school_a,
        school_b=school_b,
        admin_a=create_user(db, school_a, role="admin", full_name="Admin A"),
        teacher_1=create_user(db, school_a, full_name="Teacher One"),
        teacher_2=create_user(db, school_a, full_name="Teacher Two"),
        admin_b=create_user(db, school_b, role="admin", full_name="Admin B"),
        teacher_b=create_user(db, school_b, full_name="Teacher B"),
    )


def _names(conn: psycopg.Connection, table: str, column: str = "full_name") -> set[str]:
    return {r[column] for r in conn.execute(f"select {column} from public.{table}").fetchall()}


# --------------------------------------------------------------------------- constraints
class TestConstraints:
    def test_role_must_be_admin_or_teacher(self, db, world):
        with pytest.raises(errors.CheckViolation):
            create_user(db, world.school_a, role="principal")

    def test_phone_format_is_validated(self, db, world):
        with pytest.raises(errors.CheckViolation):
            create_user(db, world.school_a, phone="call me")

    def test_valid_phone_is_accepted(self, db, world):
        create_user(db, world.school_a, phone="+92 300 1234567")

    def test_email_is_unique_ignoring_case(self, db, world):
        create_user(db, world.school_a, email="Sana@example.com")
        # Use a distinct auth email so only the profile index is exercised.
        auth_id = db.execute(
            "insert into auth.users (email) values ('other@example.com') returning id"
        ).fetchone()["id"]
        with pytest.raises(errors.UniqueViolation):
            db.execute(
                "insert into public.profiles (id, school_id, role, full_name, email) "
                "values (%s, %s, 'teacher', 'Someone Else', 'sana@EXAMPLE.com')",
                [auth_id, world.school_a],
            )

    def test_school_code_format_and_uniqueness(self, db, world):
        with pytest.raises(errors.CheckViolation):
            create_school(db, "Bad Code School", "no spaces allowed")
        with pytest.raises(errors.UniqueViolation):
            create_school(db, "Duplicate", "SCHOOL-A")

    def test_profile_requires_existing_school(self, db):
        with pytest.raises(errors.ForeignKeyViolation):
            create_user(db, "00000000-0000-0000-0000-000000000000")

    def test_school_with_profiles_cannot_be_deleted(self, db, world):
        with pytest.raises(errors.ForeignKeyViolation):
            db.execute("delete from public.schools where id = %s", [world.school_a])

    def test_deleting_auth_user_removes_profile(self, db, world):
        db.execute("delete from auth.users where id = %s", [world.teacher_1])
        remaining = db.execute(
            "select count(*) as n from public.profiles where id = %s", [world.teacher_1]
        ).fetchone()["n"]
        assert remaining == 0

    def test_updated_at_is_refreshed_on_update(self, db, world):
        before = db.execute(
            "select updated_at from public.profiles where id = %s", [world.teacher_1]
        ).fetchone()["updated_at"]
        time.sleep(0.02)
        db.execute("update public.profiles set phone = '0300123456' where id = %s", [world.teacher_1])
        after = db.execute(
            "select updated_at from public.profiles where id = %s", [world.teacher_1]
        ).fetchone()["updated_at"]
        assert after > before


# --------------------------------------------------------------------------- anonymous
class TestAnonymous:
    @pytest.mark.parametrize("table", ["profiles", "schools"])
    def test_anon_cannot_read(self, db, world, table):
        with pytest.raises(errors.InsufficientPrivilege):
            with acting_as(db, None, role="anon"):
                db.execute(f"select * from public.{table}")


# --------------------------------------------------------------------------- reading
class TestReadAccess:
    def test_teacher_sees_only_their_own_profile(self, db, world):
        with acting_as(db, world.teacher_1):
            assert _names(db, "profiles") == {"Teacher One"}

    def test_admin_sees_every_profile_in_own_school_only(self, db, world):
        with acting_as(db, world.admin_a):
            assert _names(db, "profiles") == {"Admin A", "Teacher One", "Teacher Two"}
        with acting_as(db, world.admin_b):
            assert _names(db, "profiles") == {"Admin B", "Teacher B"}

    def test_users_see_only_their_own_school(self, db, world):
        with acting_as(db, world.teacher_1):
            assert _names(db, "schools", "name") == {"School A"}
        with acting_as(db, world.admin_b):
            assert _names(db, "schools", "name") == {"School B"}

    def test_user_without_profile_sees_nothing(self, db, world):
        stray = db.execute("insert into auth.users (email) values ('stray@example.com') returning id").fetchone()["id"]
        with acting_as(db, stray):
            assert _names(db, "profiles") == set()
            assert _names(db, "schools", "name") == set()

    def test_deactivated_user_can_read_own_profile_but_not_school(self, db, world):
        db.execute("update public.profiles set is_active = false where id = %s", [world.teacher_1])
        with acting_as(db, world.teacher_1):
            assert _names(db, "profiles") == {"Teacher One"}
            assert _names(db, "schools", "name") == set()

    def test_deactivated_admin_loses_admin_visibility(self, db, world):
        db.execute("update public.profiles set is_active = false where id = %s", [world.admin_a])
        with acting_as(db, world.admin_a):
            assert _names(db, "profiles") == {"Admin A"}


# --------------------------------------------------------------------------- helper functions
class TestHelperFunctions:
    def test_role_and_school_for_active_user(self, db, world):
        with acting_as(db, world.admin_a):
            row = db.execute(
                "select app.user_role() as r, app.user_school_id() as s, app.is_admin() as a"
            ).fetchone()
        assert (row["r"], row["s"], row["a"]) == ("admin", world.school_a, True)

    def test_teacher_is_not_admin(self, db, world):
        with acting_as(db, world.teacher_1):
            assert db.execute("select app.is_admin() as a").fetchone()["a"] is False

    def test_inactive_user_has_no_role(self, db, world):
        db.execute("update public.profiles set is_active = false where id = %s", [world.admin_a])
        with acting_as(db, world.admin_a):
            row = db.execute(
                "select app.user_role() as r, app.user_school_id() as s, app.is_admin() as a"
            ).fetchone()
        assert (row["r"], row["s"], row["a"]) == (None, None, False)

    def test_anon_cannot_call_helpers(self, db, world):
        with pytest.raises(errors.InsufficientPrivilege):
            with acting_as(db, None, role="anon"):
                db.execute("select app.user_role()")


# --------------------------------------------------------------------------- profile updates
class TestProfileUpdates:
    def test_user_can_edit_own_contact_details(self, db, world):
        with acting_as(db, world.teacher_1):
            cur = db.execute(
                "update public.profiles set full_name = 'Teacher Uno', phone = '+92 300 1111111' "
                "where id = %s",
                [world.teacher_1],
            )
            assert cur.rowcount == 1

    @pytest.mark.parametrize(
        "assignment",
        ["role = 'admin'", "email = 'new@example.com'", "must_change_password = true"],
    )
    def test_user_cannot_edit_protected_columns(self, db, world, assignment):
        with pytest.raises(errors.InsufficientPrivilege):
            with acting_as(db, world.teacher_1):
                db.execute(f"update public.profiles set {assignment} where id = %s", [world.teacher_1])

    def test_user_cannot_move_themselves_to_another_school(self, db, world):
        with pytest.raises(errors.InsufficientPrivilege):
            with acting_as(db, world.teacher_1):
                db.execute(
                    "update public.profiles set school_id = %s where id = %s",
                    [world.school_b, world.teacher_1],
                )

    def test_admin_cannot_change_role_either(self, db, world):
        with pytest.raises(errors.InsufficientPrivilege):
            with acting_as(db, world.admin_a):
                db.execute("update public.profiles set role = 'admin' where id = %s", [world.teacher_1])

    def test_teacher_cannot_edit_a_colleague(self, db, world):
        with acting_as(db, world.teacher_1):
            cur = db.execute(
                "update public.profiles set full_name = 'Hacked Name' where id = %s",
                [world.teacher_2],
            )
            assert cur.rowcount == 0

    def test_admin_can_edit_teacher_in_own_school(self, db, world):
        with acting_as(db, world.admin_a):
            cur = db.execute(
                "update public.profiles set full_name = 'Renamed Teacher' where id = %s",
                [world.teacher_1],
            )
            assert cur.rowcount == 1

    def test_admin_cannot_edit_teacher_in_other_school(self, db, world):
        with acting_as(db, world.admin_a):
            cur = db.execute(
                "update public.profiles set full_name = 'Cross School' where id = %s",
                [world.teacher_b],
            )
            assert cur.rowcount == 0

    def test_teacher_cannot_change_account_status(self, db, world):
        with pytest.raises(errors.InsufficientPrivilege):
            with acting_as(db, world.teacher_1):
                db.execute("update public.profiles set is_active = false where id = %s", [world.teacher_1])

    def test_admin_can_deactivate_and_reactivate_teacher(self, db, world):
        with acting_as(db, world.admin_a):
            off = db.execute("update public.profiles set is_active = false where id = %s", [world.teacher_1])
            on = db.execute("update public.profiles set is_active = true where id = %s", [world.teacher_1])
            assert (off.rowcount, on.rowcount) == (1, 1)

    def test_admin_cannot_deactivate_self(self, db, world):
        with pytest.raises(errors.InsufficientPrivilege):
            with acting_as(db, world.admin_a):
                db.execute("update public.profiles set is_active = false where id = %s", [world.admin_a])

    def test_admin_cannot_deactivate_teacher_in_other_school(self, db, world):
        with acting_as(db, world.admin_a):
            cur = db.execute("update public.profiles set is_active = false where id = %s", [world.teacher_b])
            assert cur.rowcount == 0

    def test_deactivated_user_cannot_reactivate_themselves(self, db, world):
        db.execute("update public.profiles set is_active = false where id = %s", [world.teacher_1])
        with acting_as(db, world.teacher_1):
            cur = db.execute(
                "update public.profiles set full_name = 'Still Here' where id = %s", [world.teacher_1]
            )
            assert cur.rowcount == 0
        # RLS hides the row from an inactive user, so the update matches nothing.
        with acting_as(db, world.teacher_1):
            cur = db.execute("update public.profiles set is_active = true where id = %s", [world.teacher_1])
            assert cur.rowcount == 0
        still_inactive = db.execute(
            "select is_active from public.profiles where id = %s", [world.teacher_1]
        ).fetchone()["is_active"]
        assert still_inactive is False

    def test_service_role_can_change_protected_columns(self, db, world):
        with acting_as(db, None, role="service_role"):
            cur = db.execute(
                "update public.profiles set must_change_password = true, is_active = false where id = %s",
                [world.teacher_1],
            )
            assert cur.rowcount == 1


# --------------------------------------------------------------------------- inserts and deletes
class TestInsertAndDelete:
    def test_authenticated_cannot_insert_profiles(self, db, world):
        auth_id = db.execute("insert into auth.users (email) values ('x@example.com') returning id").fetchone()["id"]
        with pytest.raises(errors.InsufficientPrivilege):
            with acting_as(db, world.admin_a):
                db.execute(
                    "insert into public.profiles (id, school_id, role, full_name, email) "
                    "values (%s, %s, 'admin', 'Self Made Admin', 'x@example.com')",
                    [auth_id, world.school_a],
                )

    def test_authenticated_cannot_delete_profiles(self, db, world):
        with pytest.raises(errors.InsufficientPrivilege):
            with acting_as(db, world.admin_a):
                db.execute("delete from public.profiles where id = %s", [world.teacher_1])

    def test_authenticated_cannot_create_or_delete_schools(self, db, world):
        with pytest.raises(errors.InsufficientPrivilege):
            with acting_as(db, world.admin_a):
                db.execute("insert into public.schools (name, code) values ('Rogue', 'ROGUE')")
        with pytest.raises(errors.InsufficientPrivilege):
            with acting_as(db, world.admin_a):
                db.execute("delete from public.schools where id = %s", [world.school_a])

    def test_service_role_can_insert_profiles(self, db, world):
        auth_id = db.execute("insert into auth.users (email) values ('svc@example.com') returning id").fetchone()["id"]
        with acting_as(db, None, role="service_role"):
            db.execute(
                "insert into public.profiles (id, school_id, role, full_name, email) "
                "values (%s, %s, 'teacher', 'Created By Backend', 'svc@example.com')",
                [auth_id, world.school_a],
            )


# --------------------------------------------------------------------------- schools
class TestSchoolUpdates:
    def test_admin_can_rename_own_school(self, db, world):
        with acting_as(db, world.admin_a):
            cur = db.execute("update public.schools set name = 'School A (renamed)' where id = %s", [world.school_a])
            assert cur.rowcount == 1

    def test_admin_cannot_rename_another_school(self, db, world):
        with acting_as(db, world.admin_a):
            cur = db.execute("update public.schools set name = 'Takeover' where id = %s", [world.school_b])
            assert cur.rowcount == 0

    def test_teacher_cannot_rename_school(self, db, world):
        with acting_as(db, world.teacher_1):
            cur = db.execute("update public.schools set name = 'Teacher Rename' where id = %s", [world.school_a])
            assert cur.rowcount == 0

    @pytest.mark.parametrize("assignment", ["is_demo = true", "code = 'HACKED'"])
    def test_admin_cannot_edit_protected_school_columns(self, db, world, assignment):
        with pytest.raises(errors.InsufficientPrivilege):
            with acting_as(db, world.admin_a):
                db.execute(f"update public.schools set {assignment} where id = %s", [world.school_a])
