"""Teachers may add or remove themselves as a class's teacher, inside their own school only."""

from __future__ import annotations

import pytest
from psycopg import errors

from tests.db.test_risk_rls import world  # noqa: F401  (fixture reuse)
from tests.helpers import acting_as


def options(db):
    return {row["id"]: row["mine"] for row in db.execute("select * from public.class_options()").fetchall()}


def test_teacher_sees_school_classes_but_not_other_schools(db, world):  # noqa: F811
    with acting_as(db, world.t2):
        opts = options(db)
    assert set(opts) == {world.c1, world.c2}
    assert not any(opts.values())


def test_join_gives_access_and_leave_removes_it(db, world):  # noqa: F811
    with acting_as(db, world.t2):
        db.execute("select public.join_class(%s)", [world.c2])
        assert options(db)[world.c2] is True
        assert [r["full_name"] for r in db.execute("select full_name from public.students").fetchall()] == ["Bina Two"]
        db.execute("select public.leave_class(%s)", [world.c2])
        assert db.execute("select id from public.students").fetchall() == []


def test_cannot_join_other_school_class(db, world):  # noqa: F811
    with pytest.raises(errors.NoDataFound):
        with acting_as(db, world.t1):
            db.execute("select public.join_class(%s)", [world.cb])


def test_admin_cannot_use_teacher_functions(db, world):  # noqa: F811
    with pytest.raises(errors.InsufficientPrivilege):
        with acting_as(db, world.admin_a):
            db.execute("select public.join_class(%s)", [world.c1])
    with acting_as(db, world.admin_a):
        assert options(db) == {}
