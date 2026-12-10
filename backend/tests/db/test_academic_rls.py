"""Module 3 database rules: attendance, academic scores and fees.

Key properties: only someone allowed to see the student can read or write their
records, records must be stamped with the writer's own id, fee status is correct
for today without needing a scheduled job, and nobody can cross a school.
"""

from __future__ import annotations

from datetime import date, timedelta
from types import SimpleNamespace

import psycopg
import pytest
from psycopg import errors

from tests.helpers import acting_as, assign_teacher, create_class, create_school, create_student, create_user

TODAY = date.today()


def add_attendance(conn, student_id, day=TODAY, status="present", recorded_by=None):
    row = conn.execute(
        "insert into public.attendance_records (student_id, attendance_date, status, recorded_by) "
        "values (%s, %s, %s, %s) returning id",
        [student_id, day, status, recorded_by],
    ).fetchone()
    return row["id"]


def add_score(conn, student_id, score=80, max_score=100, assessed_on=TODAY, recorded_by=None, **overrides):
    values = {"student_id": student_id, "subject": "Math", "assessment_type": "quiz", "title": "Quiz 1",
              "score": score, "max_score": max_score, "assessed_on": assessed_on, "recorded_by": recorded_by,
              **overrides}
    row = conn.execute(
        "insert into public.academic_records "
        "(student_id, subject, assessment_type, title, score, max_score, assessed_on, recorded_by) "
        "values (%(student_id)s, %(subject)s, %(assessment_type)s, %(title)s, %(score)s, %(max_score)s, "
        "%(assessed_on)s, %(recorded_by)s) returning id",
        values,
    ).fetchone()
    return row["id"]


def add_fee(conn, student_id, month=None, due=None, amount_due=5000, amount_paid=0, recorded_by=None):
    month = month or date(TODAY.year, TODAY.month, 1)
    due = due or TODAY
    row = conn.execute(
        "insert into public.fee_records "
        "(student_id, fee_month, amount_due, amount_paid, due_date, recorded_by) "
        "values (%s, %s, %s, %s, %s, %s) returning id",
        [student_id, month, amount_due, amount_paid, due, recorded_by],
    ).fetchone()
    return row["id"]


@pytest.fixture
def world(db: psycopg.Connection) -> SimpleNamespace:
    school_a = create_school(db, "School A", "SCHOOL-A")
    school_b = create_school(db, "School B", "SCHOOL-B")
    admin_a = create_user(db, school_a, role="admin", full_name="Admin A")
    t1 = create_user(db, school_a, full_name="Teacher One")
    t2 = create_user(db, school_a, full_name="Teacher Two")
    admin_b = create_user(db, school_b, role="admin", full_name="Admin B")
    tb = create_user(db, school_b, full_name="Teacher B")
    c1 = create_class(db, school_a)
    c2 = create_class(db, school_a, name="Grade 9", section=None)
    cb = create_class(db, school_b)
    assign_teacher(db, c1, t1)
    assign_teacher(db, cb, tb)
    s1 = create_student(db, school_a, class_id=c1, full_name="Ali One")
    s2 = create_student(db, school_a, class_id=c2, full_name="Bina Two")
    sb = create_student(db, school_b, class_id=cb, full_name="Other Omar")
    return SimpleNamespace(**locals())


class TestConstraints:
    def test_attendance_status_and_dates(self, db, world):
        with pytest.raises(errors.CheckViolation):
            add_attendance(db, world.s1, status="sick")
        with pytest.raises(errors.CheckViolation):
            add_attendance(db, world.s1, day=TODAY + timedelta(days=1))

    def test_one_attendance_record_per_day(self, db, world):
        add_attendance(db, world.s1)
        with pytest.raises(errors.UniqueViolation):
            add_attendance(db, world.s1)

    def test_score_bounds(self, db, world):
        with pytest.raises(errors.CheckViolation):
            add_score(db, world.s1, score=101, max_score=100)
        with pytest.raises(errors.CheckViolation):
            add_score(db, world.s1, score=-1)
        with pytest.raises(errors.CheckViolation):
            add_score(db, world.s1, max_score=0)
        with pytest.raises(errors.CheckViolation):
            add_score(db, world.s1, assessment_type="exam")
        with pytest.raises(errors.CheckViolation):
            add_score(db, world.s1, assessed_on=TODAY + timedelta(days=1))
        assert add_score(db, world.s1, score=0, max_score=0.5)

    def test_fee_bounds_and_one_per_month(self, db, world):
        add_fee(db, world.s1)
        other_month = date(TODAY.year + 1, 1, 1)
        with pytest.raises(errors.UniqueViolation):
            add_fee(db, world.s1)
        with pytest.raises(errors.CheckViolation):
            add_fee(db, world.s1, month=other_month, amount_due=-1)
        with pytest.raises(errors.CheckViolation):
            add_fee(db, world.s1, month=other_month, amount_due=100, amount_paid=101)
        # Any day of the month is normalised to the 1st by the trigger.
        normalised = add_fee(db, world.s1, month=other_month.replace(day=15))
        stored = db.execute("select fee_month from public.fee_records where id = %s", [normalised]).fetchone()
        assert stored["fee_month"] == other_month

    def test_deleting_a_student_removes_their_records(self, db, world):
        add_attendance(db, world.s1)
        add_score(db, world.s1)
        add_fee(db, world.s1)
        db.execute("delete from public.students where id = %s", [world.s1])
        for table in ("attendance_records", "academic_records", "fee_records"):
            assert db.execute(f"select count(*) as n from public.{table} where student_id = %s", [world.s1]).fetchone()["n"] == 0


class TestCrossSchoolIntegrity:
    def test_record_must_be_for_existing_student(self, db, world):
        with pytest.raises(errors.ForeignKeyViolation):
            add_attendance(db, "00000000-0000-0000-0000-000000000000")

    def test_recorder_must_be_in_the_same_school(self, db, world):
        with pytest.raises(errors.CheckViolation):
            add_attendance(db, world.s1, recorded_by=world.tb)
        with pytest.raises(errors.CheckViolation):
            add_score(db, world.s1, recorded_by=world.tb)
        with pytest.raises(errors.CheckViolation):
            add_fee(db, world.s1, recorded_by=world.tb)
        assert add_attendance(db, world.s1, recorded_by=world.admin_a)


class TestFeeStatus:
    def test_normalise_month_and_status(self, db, world):
        fee = add_fee(db, world.s1, month=date(TODAY.year, TODAY.month, 15), due=TODAY + timedelta(days=5))
        row = db.execute("select * from public.fee_records where id = %s", [fee]).fetchone()
        assert row["fee_month"].day == 1
        assert row["status"] == "pending"
        assert row["paid_on"] is None

        # due yesterday -> overdue
        fee2 = add_fee(db, world.s1, month=date(TODAY.year + 1, 3, 1), due=TODAY - timedelta(days=1))
        assert db.execute("select status from public.fee_records where id = %s", [fee2]).fetchone()["status"] == "overdue"

        # fully paid -> paid, with a date, even if the due date is in the past
        fee3 = add_fee(db, world.s1, month=date(TODAY.year + 1, 2, 1), due=TODAY - timedelta(days=5), amount_paid=5000)
        row3 = db.execute("select status, paid_on from public.fee_records where id = %s", [fee3]).fetchone()
        assert (row3["status"], row3["paid_on"]) == ("paid", TODAY)

    def test_view_reports_status_as_of_today(self, db, world):
        fee = add_fee(db, world.s1, due=TODAY + timedelta(days=2), amount_due=1000, amount_paid=400)
        row = db.execute("select * from public.fee_records_current where id = %s", [fee]).fetchone()
        assert (row["status"], row["balance"], row["paid_on"]) == ("pending", 600, None)
        # The due date passes (simulated by updating directly), view must say overdue
        db.execute("update public.fee_records set due_date = %s where id = %s", [TODAY - timedelta(days=1), fee])
        row = db.execute("select * from public.fee_records_current where id = %s", [fee]).fetchone()
        assert row["status"] == "overdue"
        assert row["paid_on"] is None
        # Paying the balance brings it back to paid and sets the date
        db.execute("update public.fee_records set amount_paid = 1000 where id = %s", [fee])
        row = db.execute("select * from public.fee_records_current where id = %s", [fee]).fetchone()
        assert (row["status"], row["balance"]) == ("paid", 0)
        assert row["paid_on"] is not None


class TestAttendancePercentage:
    def test_late_counts_as_present_excused_is_ignored(self, db):
        assert db.execute("select app.attendance_percentage(8, 1, 1) as p").fetchone()["p"] == 90.0
        assert db.execute("select app.attendance_percentage(0, 0, 0) as p").fetchone()["p"] is None
        assert db.execute("select app.attendance_percentage(7, 0, 3) as p").fetchone()["p"] == 70.0


class TestReadAccess:
    def test_teacher_sees_records_for_assigned_class_only(self, db, world):
        a1, a2, ab = add_attendance(db, world.s1), add_attendance(db, world.s2), add_attendance(db, world.sb)
        with acting_as(db, world.t1):
            ids = {r["id"] for r in db.execute("select id from public.attendance_records").fetchall()}
            assert ids == {a1}
            assert a2 not in ids and ab not in ids
        with acting_as(db, world.t2):
            assert db.execute("select count(*) as n from public.attendance_records").fetchone()["n"] == 0

    def test_admin_sees_own_school_records_only(self, db, world):
        a1, a2, ab = add_attendance(db, world.s1), add_score(db, world.s2), add_fee(db, world.sb)
        with acting_as(db, world.admin_a):
            assert {r["id"] for r in db.execute("select id from public.attendance_records").fetchall()} == {a1}
            assert {r["id"] for r in db.execute("select id from public.academic_records").fetchall()} == {a2}
            assert db.execute("select count(*) as n from public.fee_records").fetchone()["n"] == 0
        with acting_as(db, world.admin_b):
            assert {r["id"] for r in db.execute("select id from public.fee_records").fetchall()} == {ab}

    def test_deactivated_teacher_sees_nothing(self, db, world):
        add_attendance(db, world.s1)
        db.execute("update public.profiles set is_active = false where id = %s", [world.t1])
        with acting_as(db, world.t1):
            assert db.execute("select count(*) as n from public.attendance_records").fetchone()["n"] == 0

    def test_anon_cannot_read(self, db, world):
        for table in ("attendance_records", "academic_records", "fee_records"):
            with pytest.raises(errors.InsufficientPrivilege):
                with acting_as(db, None, role="anon"):
                    db.execute(f"select * from public.{table}")


class TestWriteAccess:
    def test_teacher_can_create_and_update_own_class_records(self, db, world):
        with acting_as(db, world.t1):
            attendance = db.execute(
                "insert into public.attendance_records (student_id, attendance_date, status, recorded_by) "
                "values (%s, %s, 'present', %s) returning id", [world.s1, TODAY, world.t1]
            ).fetchone()["id"]
            assert db.execute(
                "update public.attendance_records set status = 'absent' where id = %s", [attendance]
            ).rowcount == 1
            score = db.execute(
                "insert into public.academic_records "
                "(student_id, subject, assessment_type, title, score, max_score, assessed_on, recorded_by) "
                "values (%s, 'Math', 'test', 'Test 1', 8, 10, %s, %s) returning id",
                [world.s1, TODAY, world.t1],
            ).fetchone()["id"]
            fee = db.execute(
                "insert into public.fee_records (student_id, fee_month, amount_due, due_date, recorded_by) "
                "values (%s, date_trunc('month', %s::date), 1000, %s, %s) returning id",
                [world.s1, TODAY, TODAY, world.t1],
            ).fetchone()["id"]
            assert score and fee

    def test_teacher_cannot_forge_the_recorder(self, db, world):
        # The BEFORE trigger and RLS both refuse; either error is a valid denial.
        with pytest.raises((errors.InsufficientPrivilege, errors.CheckViolation)):
            with acting_as(db, world.t1):
                db.execute(
                    "insert into public.attendance_records (student_id, attendance_date, status, recorded_by) "
                    "values (%s, %s, 'present', %s)", [world.s1, TODAY, world.admin_a]
                )

    def test_teacher_cannot_write_for_another_class_or_school(self, db, world):
        for student in (world.s2, world.sb):
            with pytest.raises((errors.InsufficientPrivilege, errors.ForeignKeyViolation, errors.CheckViolation)):
                with acting_as(db, world.t1):
                    db.execute(
                        "insert into public.attendance_records (student_id, attendance_date, status, recorded_by) "
                        "values (%s, %s, 'present', %s)", [student, TODAY, world.t1]
                    )
            with pytest.raises((errors.InsufficientPrivilege, errors.ForeignKeyViolation, errors.CheckViolation)):
                with acting_as(db, world.t1):
                    db.execute(
                        "insert into public.fee_records (student_id, fee_month, amount_due, due_date, recorded_by) "
                        "values (%s, date_trunc('month', %s::date), 100, %s, %s)",
                        [student, TODAY, TODAY, world.t1],
                    )

    def test_teacher_cannot_update_or_delete_records_outside_scope(self, db, world):
        score = add_score(db, world.s2)
        fee = add_fee(db, world.s2)
        with acting_as(db, world.t1):
            assert db.execute("update public.academic_records set score = 1 where id = %s", [score]).rowcount == 0
            assert db.execute("delete from public.fee_records where id = %s", [fee]).rowcount == 0
            assert db.execute("delete from public.academic_records where id = %s", [score]).rowcount == 0

    def test_teacher_cannot_delete_at_all(self, db, world):
        attendance = add_attendance(db, world.s1, recorded_by=world.t1)
        with acting_as(db, world.t1):
            assert db.execute("delete from public.attendance_records where id = %s", [attendance]).rowcount == 0
        assert db.execute("select count(*) as n from public.attendance_records where id = %s", [attendance]).fetchone()["n"] == 1

    def test_admin_can_write_for_any_student_in_own_school_and_delete(self, db, world):
        with acting_as(db, world.admin_a):
            attendance = db.execute(
                "insert into public.attendance_records (student_id, attendance_date, status, recorded_by) "
                "values (%s, %s, 'present', %s) returning id", [world.s1, TODAY, world.admin_a]
            ).fetchone()["id"]
            assert db.execute("delete from public.attendance_records where id = %s", [attendance]).rowcount == 1
        with pytest.raises((errors.InsufficientPrivilege, errors.CheckViolation, errors.ForeignKeyViolation)):
            with acting_as(db, world.admin_a):
                db.execute(
                    "insert into public.attendance_records (student_id, attendance_date, status, recorded_by) "
                    "values (%s, %s, 'present', %s)", [world.sb, TODAY, world.admin_a]
                )

    def test_updated_at_is_maintained(self, db, world):
        score = add_score(db, world.s1)
        before = db.execute("select updated_at from public.academic_records where id = %s", [score]).fetchone()["updated_at"]
        db.execute("update public.academic_records set score = 90 where id = %s", [score])
        after = db.execute("select updated_at from public.academic_records where id = %s", [score]).fetchone()["updated_at"]
        assert after > before
