"""Module 6: follow-up cases are visible and editable only inside the student's school and class."""

from __future__ import annotations

import pytest
from psycopg import errors

from tests.db.test_risk_rls import add_prediction, world  # noqa: F401  (fixture reuse)
from tests.helpers import acting_as


def insert_case(conn, student_id, prediction_id, recorded_by, status="acknowledged"):
    return conn.execute(
        "insert into public.interventions (student_id, prediction_id, status, recorded_by) "
        "values (%s, %s, %s, %s) returning id",
        [student_id, prediction_id, status, recorded_by],
    ).fetchone()["id"]


def test_teacher_records_a_case_for_their_student(db, world):  # noqa: F811
    pred = add_prediction(db, world.s1, level="high", score=0.8)
    with acting_as(db, world.t1):
        insert_case(db, world.s1, pred, world.t1)
        rows = db.execute("select status from public.interventions").fetchall()
    assert [r["status"] for r in rows] == ["acknowledged"]


def test_teacher_cannot_touch_unassigned_class_or_other_school(db, world):  # noqa: F811
    pred_s2 = add_prediction(db, world.s2, level="high", score=0.8)
    pred_sb = add_prediction(db, world.sb, level="high", score=0.8)
    for student, pred in ((world.s2, pred_s2), (world.sb, pred_sb)):
        with pytest.raises((errors.InsufficientPrivilege, errors.CheckViolation)):
            with acting_as(db, world.t1):
                insert_case(db, student, pred, world.t1)


def test_other_school_admin_cannot_read_cases(db, world):  # noqa: F811
    pred = add_prediction(db, world.s1, level="high", score=0.8)
    insert_case(db, world.s1, pred, world.admin_a)
    with acting_as(db, world.admin_b):
        assert db.execute("select id from public.interventions").fetchall() == []
    with acting_as(db, world.admin_a):
        assert len(db.execute("select id from public.interventions").fetchall()) == 1


def test_cannot_stamp_someone_else_as_recorder(db, world):  # noqa: F811
    pred = add_prediction(db, world.s1, level="high", score=0.8)
    with pytest.raises((errors.InsufficientPrivilege, errors.CheckViolation)):
        with acting_as(db, world.t1):
            insert_case(db, world.s1, pred, world.admin_a)


def test_prediction_must_belong_to_the_student(db, world):  # noqa: F811
    other = add_prediction(db, world.s2, level="high", score=0.8)
    with pytest.raises(errors.CheckViolation):
        insert_case(db, world.s1, other, world.admin_a)


def test_one_case_per_prediction_and_valid_status(db, world):  # noqa: F811
    pred = add_prediction(db, world.s1, level="high", score=0.8)
    insert_case(db, world.s1, pred, world.admin_a)
    with pytest.raises(errors.UniqueViolation):
        insert_case(db, world.s1, pred, world.admin_a)


def test_unknown_status_is_rejected(db, world):  # noqa: F811
    pred = add_prediction(db, world.s1, level="high", score=0.8)
    with pytest.raises(errors.CheckViolation):
        insert_case(db, world.s1, pred, world.admin_a, status="closed")
