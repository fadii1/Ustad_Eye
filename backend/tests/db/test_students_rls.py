"""Module 2 database rules: classes, class_teachers and students.

The most important property tested here: a teacher can only see the classes they
teach and the students in them, and nobody can cross a school boundary.
"""

from __future__ import annotations

from types import SimpleNamespace

import psycopg
import pytest
from psycopg import errors

from tests.helpers import acting_as, assign_teacher, create_class, create_school, create_student, create_user


@pytest.fixture
def world(db: psycopg.Connection) -> SimpleNamespace:
    school_a = create_school(db, "School A", "SCHOOL-A")
    school_b = create_school(db, "School B", "SCHOOL-B")
    admin_a = create_user(db, school_a, role="admin", full_name="Admin A")
    t1 = create_user(db, school_a, full_name="Teacher One")
    t2 = create_user(db, school_a, full_name="Teacher Two")
    admin_b = create_user(db, school_b, role="admin", full_name="Admin B")
    tb = create_user(db, school_b, full_name="Teacher B")
    c1 = create_class(db, school_a, name="Grade 8", section="A")
    c2 = create_class(db, school_a, name="Grade 9", section=None)
    cb = create_class(db, school_b, name="Grade 8", section="A")
    assign_teacher(db, c1, t1)
    assign_teacher(db, cb, tb)
    s1 = create_student(db, school_a, class_id=c1, full_name="Ali One", roll_number="01")
    s2 = create_student(db, school_a, class_id=c2, full_name="Bina Two", roll_number="02")
    su = create_student(db, school_a, class_id=None, full_name="Unassigned Uma")
    sb = create_student(db, school_b, class_id=cb, full_name="Other School Omar", roll_number="01")
    return SimpleNamespace(**locals())


def names(conn: psycopg.Connection, table: str, column: str = "full_name") -> set[str]:
    return {r[column] for r in conn.execute(f"select {column} from public.{table}").fetchall()}


def class_labels(conn: psycopg.Connection) -> set[str]:
    return {f"{r['name']} {r['section'] or '-'}" for r in conn.execute("select name, section from public.classes").fetchall()}


class TestClassConstraints:
    @pytest.mark.parametrize(
        "kwargs",
        [{"academic_year": "twenty six"}, {"name": "  "}],
    )
    def test_invalid_class_values(self, db, world, kwargs):
        values = {"name": "Grade 7", "section": "C", "academic_year": "2026-2027", **kwargs}
        with pytest.raises(errors.CheckViolation):
            create_class(db, world.school_a, **values)

    def test_blank_section_becomes_null(self, db, world):
        class_id = create_class(db, world.school_a, name="Grade 7", section=" ")
        assert db.execute("select section from public.classes where id = %s", [class_id]).fetchone()["section"] is None

    def test_year_formats(self, db, world):
        assert create_class(db, world.school_a, name="Grade 6", section="D", academic_year="2026")
        assert create_class(db, world.school_a, name="Grade 6", section="E", academic_year="2026-27")
        assert create_class(db, world.school_a, name="Grade 6", section="F", academic_year="2026-2027")

    def test_duplicate_class_is_rejected_even_with_no_section(self, db, world):
        create_class(db, world.school_a, name="Grade 10", section=None)
        with pytest.raises(errors.UniqueViolation):
            create_class(db, world.school_a, name="Grade 10", section=None)
        with pytest.raises(errors.UniqueViolation):
            create_class(db, world.school_a, name=" grade 10 ", section="")

    def test_same_name_in_another_year_or_school_is_allowed(self, db, world):
        assert create_class(db, world.school_a, name="Grade 8", section="A", academic_year="2027-2028")
        assert create_class(db, world.school_b, name="Grade 7", section="A", academic_year="2026-2027")


class TestClassTeacherIntegrity:
    def test_only_teachers_can_be_assigned(self, db, world):
        with pytest.raises(errors.CheckViolation):
            assign_teacher(db, world.c2, world.admin_a)

    def test_teacher_from_another_school_cannot_be_assigned(self, db, world):
        with pytest.raises(errors.CheckViolation):
            assign_teacher(db, world.c2, world.tb)

    def test_unknown_teacher_or_class_is_rejected(self, db, world):
        with pytest.raises(errors.ForeignKeyViolation):
            assign_teacher(db, world.c2, "00000000-0000-0000-0000-000000000000")
        with pytest.raises(errors.ForeignKeyViolation):
            assign_teacher(db, "00000000-0000-0000-0000-000000000000", world.t2)

    def test_deleting_a_class_removes_assignments(self, db, world):
        db.execute("delete from public.classes where id = %s", [world.c1])
        count = db.execute("select count(*) as n from public.class_teachers where class_id = %s", [world.c1]).fetchone()["n"]
        assert count == 0

    def test_deleting_a_class_unassigns_students_but_keeps_them(self, db, world):
        db.execute("delete from public.classes where id = %s", [world.c1])
        row = db.execute("select class_id from public.students where id = %s", [world.s1]).fetchone()
        assert row["class_id"] is None


class TestStudentConstraints:
    def test_roll_number_unique_ignoring_case_and_spaces(self, db, world):
        with pytest.raises(errors.UniqueViolation):
            create_student(db, world.school_a, full_name="Another One", roll_number=" 01 ")

    def test_same_roll_in_another_school_is_fine(self, db, world):
        create_student(db, world.school_b, full_name="Same Roll", roll_number="02")

    def test_blank_roll_numbers_become_null_and_may_repeat(self, db, world):
        a = create_student(db, world.school_a, full_name="Blank A", roll_number="   ")
        b = create_student(db, world.school_a, full_name="Blank B", roll_number="")
        assert a and b

    def test_names_are_trimmed(self, db, world):
        student = create_student(db, world.school_a, full_name="  Padded Name  ", guardian_name="  Guardian Name ")
        row = db.execute("select full_name, guardian_name from public.students where id = %s", [student]).fetchone()
        assert (row["full_name"], row["guardian_name"]) == ("Padded Name", "Guardian Name")

    @pytest.mark.parametrize(
        "overrides",
        [
            {"gender": "unknown"},
            {"guardian_phone": "call me"},
            {"guardian_email": "not-an-email"},
            {"date_of_birth": "2030-01-01"},
            {"date_of_birth": "1900-01-01"},
            {"status": "expelled"},
        ],
    )
    def test_invalid_student_values(self, db, world, overrides):
        with pytest.raises(errors.CheckViolation):
            create_student(db, world.school_a, full_name="Invalid Child", **overrides)

    def test_student_cannot_be_put_in_another_schools_class(self, db, world):
        with pytest.raises(errors.CheckViolation):
            create_student(db, world.school_a, class_id=world.cb, full_name="Wrong School")
        db.execute("update public.students set class_id = %s where id = %s", [world.c1, world.s1])
        with pytest.raises(errors.CheckViolation):
            db.execute("update public.students set class_id = %s where id = %s", [world.cb, world.s1])

    def test_status_change_dates(self, db, world):
        row = db.execute("select status, status_changed_on from public.students where id = %s", [world.s1]).fetchone()
        assert (row["status"], row["status_changed_on"]) == ("active", None)
        db.execute("update public.students set status = 'dropped_out' where id = %s", [world.s1])
        row = db.execute("select status_changed_on from public.students where id = %s", [world.s1]).fetchone()
        assert row["status_changed_on"] is not None
        db.execute("update public.students set status = 'active' where id = %s", [world.s1])
        row = db.execute("select status_changed_on from public.students where id = %s", [world.s1]).fetchone()
        assert row["status_changed_on"] is None

    def test_insert_as_dropped_out_records_the_date(self, db, world):
        student = create_student(db, world.school_a, full_name="Already Left", status="dropped_out")
        row = db.execute("select status_changed_on from public.students where id = %s", [student]).fetchone()
        assert row["status_changed_on"] is not None


class TestClassReadAccess:
    def test_admin_sees_own_school_classes(self, db, world):
        with acting_as(db, world.admin_a):
            assert class_labels(db) == {"Grade 8 A", "Grade 9 -"}
        with acting_as(db, world.admin_b):
            assert class_labels(db) == {"Grade 8 A"}

    def test_teacher_sees_only_assigned_classes(self, db, world):
        with acting_as(db, world.t1):
            assert class_labels(db) == {"Grade 8 A"}
        with acting_as(db, world.t2):
            assert class_labels(db) == set()
        with acting_as(db, world.tb):
            assert class_labels(db) == {"Grade 8 A"}

    def test_deactivated_teacher_sees_nothing(self, db, world):
        db.execute("update public.profiles set is_active = false where id = %s", [world.t1])
        with acting_as(db, world.t1):
            assert class_labels(db) == set()
            assert names(db, "students") == set()

    def test_anon_sees_nothing(self, db, world):
        with pytest.raises(errors.InsufficientPrivilege):
            with acting_as(db, None, role="anon"):
                db.execute("select * from public.classes")
        with pytest.raises(errors.InsufficientPrivilege):
            with acting_as(db, None, role="anon"):
                db.execute("select * from public.students")


class TestAssignmentReadAccess:
    def test_admin_sees_assignments_in_own_school_only(self, db, world):
        with acting_as(db, world.admin_a):
            ids = {r["teacher_id"] for r in db.execute("select teacher_id from public.class_teachers").fetchall()}
            assert ids == {world.t1}
        with acting_as(db, world.admin_b):
            ids = {r["teacher_id"] for r in db.execute("select teacher_id from public.class_teachers").fetchall()}
            assert ids == {world.tb}

    def test_teacher_sees_only_own_assignment(self, db, world):
        assign_teacher(db, world.c2, world.t2)
        with acting_as(db, world.t1):
            ids = {r["teacher_id"] for r in db.execute("select teacher_id from public.class_teachers").fetchall()}
            assert ids == {world.t1}

    def test_teacher_cannot_change_assignments(self, db, world):
        # The BEFORE trigger and RLS both refuse; the exact error depends on which runs first.
        with pytest.raises((errors.InsufficientPrivilege, errors.ForeignKeyViolation, errors.CheckViolation)):
            with acting_as(db, world.t1):
                db.execute(
                    "insert into public.class_teachers (class_id, teacher_id) values (%s, %s)",
                    [world.c2, world.t1],
                )
        with acting_as(db, world.t1):
            assert db.execute(
                "delete from public.class_teachers where class_id = %s", [world.c1]
            ).rowcount == 0
        assert db.execute("select count(*) as n from public.class_teachers where class_id = %s", [world.c1]).fetchone()["n"] == 1

    def test_admin_can_assign_and_unassign_in_own_school(self, db, world):
        with acting_as(db, world.admin_a):
            db.execute("insert into public.class_teachers (class_id, teacher_id) values (%s, %s)", [world.c2, world.t2])
            deleted = db.execute("delete from public.class_teachers where class_id = %s", [world.c1])
            assert deleted.rowcount == 1

    def test_admin_cannot_assign_into_another_school(self, db, world):
        # The BEFORE trigger and RLS both refuse; the exact error depends on which runs first.
        with pytest.raises((errors.InsufficientPrivilege, errors.ForeignKeyViolation, errors.CheckViolation)):
            with acting_as(db, world.admin_b):
                db.execute("insert into public.class_teachers (class_id, teacher_id) values (%s, %s)", [world.c1, world.tb])


class TestStudentReadAccess:
    def test_admin_sees_all_students_in_own_school_only(self, db, world):
        with acting_as(db, world.admin_a):
            assert names(db, "students") == {"Ali One", "Bina Two", "Unassigned Uma"}
        with acting_as(db, world.admin_b):
            assert names(db, "students") == {"Other School Omar"}

    def test_teacher_sees_only_students_of_assigned_classes(self, db, world):
        with acting_as(db, world.t1):
            assert names(db, "students") == {"Ali One"}
        with acting_as(db, world.t2):
            assert names(db, "students") == set()

    def test_assigning_another_class_widens_access(self, db, world):
        assign_teacher(db, world.c2, world.t1)
        with acting_as(db, world.t1):
            assert names(db, "students") == {"Ali One", "Bina Two"}
        with acting_as(db, world.t1):
            assert db.execute("select app.can_access_student(%s) as ok", [world.s2]).fetchone()["ok"] is True
            assert db.execute("select app.can_access_student(%s) as ok", [world.sb]).fetchone()["ok"] is False

    def test_unassigned_students_are_not_visible_to_teachers(self, db, world):
        with acting_as(db, world.t1):
            assert db.execute("select app.can_access_student(%s) as ok", [world.su]).fetchone()["ok"] is False

    def test_teacher_can_read_but_not_write_students(self, db, world):
        with acting_as(db, world.t1):
            assert db.execute(
                "update public.students set full_name = 'Renamed' where id = %s", [world.s1]
            ).rowcount == 0
            assert db.execute(
                "delete from public.students where id = %s", [world.s1]
            ).rowcount == 0
        with pytest.raises((errors.InsufficientPrivilege, errors.ForeignKeyViolation)):
            with acting_as(db, world.t1):
                db.execute(
                    "insert into public.students (school_id, full_name, gender, guardian_name, guardian_phone) "
                    "values (%s, 'New Child', 'female', 'G', '+92 300 1234567')",
                    [world.school_a],
                )
        assert db.execute("select count(*) as n from public.students where id = %s", [world.s1]).fetchone()["n"] == 1

    def test_admin_can_insert_update_and_delete_students(self, db, world):
        with acting_as(db, world.admin_a):
            new_id = db.execute(
                "insert into public.students (school_id, class_id, full_name, gender, guardian_name, guardian_phone) "
                "values (%s, %s, 'New Child', 'male', 'Guardian', '+92 300 1234567') returning id",
                [world.school_a, world.c1],
            ).fetchone()["id"]
            assert db.execute("update public.students set full_name = 'New Name' where id = %s", [new_id]).rowcount == 1
            assert db.execute("delete from public.students where id = %s", [new_id]).rowcount == 1

    def test_admin_cannot_write_in_another_school(self, db, world):
        with pytest.raises(errors.InsufficientPrivilege):
            with acting_as(db, world.admin_a):
                db.execute(
                    "insert into public.students (school_id, full_name, gender, guardian_name, guardian_phone) "
                    "values (%s, 'Cross School', 'male', 'Guardian', '+92 300 1234567')",
                    [world.school_b],
                )
        with acting_as(db, world.admin_a):
            assert db.execute("update public.students set full_name = 'Hack' where id = %s", [world.sb]).rowcount == 0
            assert db.execute("delete from public.students where id = %s", [world.sb]).rowcount == 0

    def test_teacher_inserts_still_denied_even_with_foreign_class(self, db, world):
        with pytest.raises((errors.InsufficientPrivilege, errors.ForeignKeyViolation, errors.CheckViolation)):
            with acting_as(db, world.t1):
                db.execute(
                    "insert into public.students (school_id, class_id, full_name, gender, guardian_name, guardian_phone) "
                    "values (%s, %s, 'Sneaky', 'female', 'Guardian', '+92 300 1234567')",
                    [world.school_a, world.cb],
                )
        remaining = db.execute("select count(*) as n from public.students where full_name = 'Sneaky'").fetchone()["n"]
        assert remaining == 0
