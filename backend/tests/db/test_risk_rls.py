"""Module 4 model registry and prediction security."""

from __future__ import annotations

from datetime import date, timedelta
from types import SimpleNamespace

import psycopg
import pytest
from psycopg import errors
from ustaad_ml.baseline import BASELINE_CONFIG, BASELINE_MODEL_VERSION

from tests.helpers import acting_as, assign_teacher, create_class, create_school, create_student, create_user

BASELINE_ID = "b0000000-0000-4000-8000-000000000001"
TODAY = date.today()


def add_prediction(conn, student_id, *, level="low", score=0.1, model_id=BASELINE_ID, created_at=None, created_by=None):
    values = {
        "student_id": student_id,
        "model_id": model_id,
        "as_of_date": TODAY,
        "risk_level": level,
        "risk_score": score,
        "data_sufficiency": "ok",
        "features": "{}",
        "explanation": "[]",
        "created_by": created_by,
    }
    if created_at is None:
        return conn.execute(
            "insert into public.risk_predictions "
            "(student_id, model_id, as_of_date, risk_level, risk_score, data_sufficiency, features, explanation, created_by) "
            "values (%(student_id)s, %(model_id)s, %(as_of_date)s, %(risk_level)s, %(risk_score)s, "
            "%(data_sufficiency)s, %(features)s, %(explanation)s, %(created_by)s) returning id",
            values,
        ).fetchone()["id"]
    values["created_at"] = created_at
    return conn.execute(
        "insert into public.risk_predictions "
        "(student_id, model_id, as_of_date, risk_level, risk_score, data_sufficiency, features, explanation, created_by, created_at) "
        "values (%(student_id)s, %(model_id)s, %(as_of_date)s, %(risk_level)s, %(risk_score)s, "
        "%(data_sufficiency)s, %(features)s, %(explanation)s, %(created_by)s, %(created_at)s) returning id",
        values,
    ).fetchone()["id"]


@pytest.fixture
def world(db: psycopg.Connection) -> SimpleNamespace:
    school_a = create_school(db, "School A", "SCHOOL-A")
    school_b = create_school(db, "School B", "SCHOOL-B")
    admin_a = create_user(db, school_a, role="admin", full_name="Admin A")
    t1 = create_user(db, school_a, full_name="Teacher One")
    t2 = create_user(db, school_a, full_name="Teacher Two")
    admin_b = create_user(db, school_b, role="admin", full_name="Admin B")
    c1 = create_class(db, school_a, name="Grade 8", section="A")
    c2 = create_class(db, school_a, name="Grade 9", section=None)
    cb = create_class(db, school_b, name="Grade 8", section="A")
    assign_teacher(db, c1, t1)
    s1 = create_student(db, school_a, class_id=c1, full_name="Ali One")
    s2 = create_student(db, school_a, class_id=c2, full_name="Bina Two")
    sb = create_student(db, school_b, class_id=cb, full_name="Other Omar")
    return SimpleNamespace(**locals())


class TestModelRegistry:
    def test_baseline_is_registered_without_metrics(self, db):
        row = db.execute("select * from public.ml_models where id = %s", [BASELINE_ID]).fetchone()
        assert row["version"] == BASELINE_MODEL_VERSION
        assert row["model_type"] == "baseline_rules"
        assert row["trained_on"] == "none"
        assert row["metrics"] is None
        assert row["is_active"] is True
        assert row["school_id"] is None
        assert row["config"]["weights"] == BASELINE_CONFIG["weights"]
        assert row["config"]["level_thresholds"] == BASELINE_CONFIG["level_thresholds"]

    def test_synthetic_model_cannot_be_active(self, db, world):
        with pytest.raises(errors.CheckViolation):
            db.execute(
                "insert into public.ml_models "
                "(version, model_type, trained_on, n_train, n_positive, metrics, is_active) "
                "values ('synthetic-v1', 'sklearn', 'synthetic', 100, 20, '{\"roc_auc\": 0.8}', true)"
            )

    def test_baseline_cannot_claim_metrics(self, db):
        with pytest.raises(errors.CheckViolation):
            db.execute(
                "insert into public.ml_models (version, model_type, trained_on, metrics) "
                "values ('fake-baseline', 'baseline_rules', 'none', '{\"accuracy\": 0.99}')"
            )

    def test_sklearn_needs_metrics_and_positive_counts(self, db):
        with pytest.raises(errors.CheckViolation):
            db.execute(
                "insert into public.ml_models (version, model_type, trained_on) "
                "values ('no-metrics', 'sklearn', 'real')"
            )
        with pytest.raises(errors.CheckViolation):
            db.execute(
                "insert into public.ml_models (version, model_type, trained_on, n_train, n_positive, metrics) "
                "values ('bad-counts', 'sklearn', 'real', 10, 20, '{\"roc_auc\": 0.8}')"
            )

    def test_authenticated_users_can_read_global_model_but_not_write(self, db, world):
        with acting_as(db, world.t1):
            rows = db.execute("select version from public.ml_models").fetchall()
            assert [row["version"] for row in rows] == [BASELINE_MODEL_VERSION]
        with pytest.raises(errors.InsufficientPrivilege):
            with acting_as(db, world.admin_a):
                db.execute(
                    "insert into public.ml_models (version, model_type, trained_on) "
                    "values ('unauthorized', 'baseline_rules', 'none')"
                )
        with pytest.raises(errors.InsufficientPrivilege):
            with acting_as(db, world.admin_a):
                db.execute("update public.ml_models set is_active = false where id = %s", [BASELINE_ID])

    def test_service_role_can_manage_registry(self, db, world):
        with acting_as(db, None, role="service_role"):
            db.execute(
                "insert into public.ml_models "
                "(version, model_type, trained_on, n_train, n_positive, metrics) "
                "values ('real-v1', 'sklearn', 'real', 400, 40, '{\"roc_auc\": 0.81}')"
            )
            assert db.execute(
                "select count(*) as n from public.ml_models where version = 'real-v1'"
            ).fetchone()["n"] == 1


class TestPredictionAccess:
    def test_predictions_are_written_only_by_backend(self, db, world):
        pred = add_prediction(db, world.s1)
        with pytest.raises(errors.InsufficientPrivilege):
            with acting_as(db, world.admin_a):
                db.execute(
                    "insert into public.risk_predictions "
                    "(student_id, model_id, as_of_date, risk_level, risk_score, data_sufficiency, features, explanation) "
                    "values (%s, %s, %s, 'high', 0.9, 'ok', '{}', '[]')",
                    [world.s1, BASELINE_ID, TODAY],
                )
        with pytest.raises(errors.InsufficientPrivilege):
            with acting_as(db, world.admin_a):
                db.execute("update public.risk_predictions set risk_level = 'low' where id = %s", [pred])
        with pytest.raises(errors.InsufficientPrivilege):
            with acting_as(db, world.admin_a):
                db.execute("delete from public.risk_predictions where id = %s", [pred])

    def test_teacher_reads_only_assigned_student_predictions(self, db, world):
        p1, p2, pb = add_prediction(db, world.s1), add_prediction(db, world.s2), add_prediction(db, world.sb)
        with acting_as(db, world.t1):
            ids = {row["id"] for row in db.execute("select id from public.risk_predictions").fetchall()}
            assert ids == {p1}
        with acting_as(db, world.t2):
            assert db.execute("select count(*) as n from public.risk_predictions").fetchone()["n"] == 0
        with acting_as(db, world.admin_a):
            ids = {row["id"] for row in db.execute("select id from public.risk_predictions").fetchall()}
            assert ids == {p1, p2}
        with acting_as(db, world.admin_b):
            ids = {row["id"] for row in db.execute("select id from public.risk_predictions").fetchall()}
            assert ids == {pb}

    def test_latest_view_returns_newest_per_student(self, db, world):
        add_prediction(
            db, world.s1, level="high", score=0.9,
            created_at=TODAY - timedelta(days=1),
        )
        new = add_prediction(db, world.s1, level="medium", score=0.5)
        with acting_as(db, world.t1):
            rows = db.execute(
                "select id, risk_level from public.latest_risk_predictions where student_id = %s",
                [world.s1],
            ).fetchall()
            assert len(rows) == 1
            assert rows[0]["id"] == new
            assert rows[0]["risk_level"] == "medium"

    def test_student_risk_overview_has_class_and_model_metadata(self, db, world):
        add_prediction(db, world.s1, level="high", score=0.8)
        with acting_as(db, world.t1):
            row = db.execute(
                "select * from public.student_risk_overview where student_id = %s", [world.s1]
            ).fetchone()
            assert row["full_name"] == "Ali One"
            assert row["class_label"] == "Grade 8 / A"
            assert row["risk_level"] == "high"
            assert row["model_version"] == BASELINE_MODEL_VERSION
            assert row["model_type"] == "baseline_rules"
            assert row["model_metrics"] is None
        with acting_as(db, world.t2):
            assert db.execute(
                "select count(*) as n from public.student_risk_overview"
            ).fetchone()["n"] == 0

    def test_students_without_predictions_are_still_listed(self, db, world):
        add_prediction(db, world.s1)
        with acting_as(db, world.t1):
            row = db.execute(
                "select student_id, risk_level from public.student_risk_overview where student_id = %s",
                [world.s1],
            ).fetchone()
            assert row["risk_level"] == "low"
        with acting_as(db, world.admin_a):
            rows = db.execute("select student_id, risk_level from public.student_risk_overview").fetchall()
            assert {row["student_id"] for row in rows} == {world.s1, world.s2}
            assert any(row["risk_level"] is None for row in rows)

    def test_deleting_student_removes_predictions(self, db, world):
        add_prediction(db, world.s1)
        db.execute("delete from public.students where id = %s", [world.s1])
        assert db.execute("select count(*) as n from public.risk_predictions").fetchone()["n"] == 0

    def test_invalid_prediction_values(self, db, world):
        with pytest.raises(errors.CheckViolation):
            add_prediction(db, world.s1, level="critical")
        with pytest.raises(errors.CheckViolation):
            add_prediction(db, world.s1, score=1.5)
