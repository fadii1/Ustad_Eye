"""First-admin bootstrap (the logic behind scripts/create_first_admin.py)."""

from __future__ import annotations

import pytest

from app.core.errors import ConflictError
from app.db.admin_client import create_service_client
from app.db.clients import get_http_client
from app.services.bootstrap import bootstrap_admin
from tests.helpers import create_school, create_user


@pytest.fixture
def service_db(settings):
    return create_service_client(settings, get_http_client())


def run(service_db, fake_auth, **overrides):
    args = {
        "school_name": "Green Valley School",
        "school_code": "GVS",
        "email": "Principal@Example.com",
        "full_name": "Ayesha Khan",
        "password": "a-long-enough-password",
    }
    return bootstrap_admin(service_db, fake_auth, **{**args, **overrides})


def test_creates_school_and_administrator(service_db, fake_auth, db):
    school_id, user_id = run(service_db, fake_auth)

    school = db.execute("select * from public.schools where id = %s", [school_id]).fetchone()
    assert (school["name"], school["code"], school["is_demo"]) == ("Green Valley School", "GVS", False)
    admin = db.execute("select * from public.profiles where id = %s", [user_id]).fetchone()
    assert (admin["role"], admin["email"], admin["school_id"]) == ("admin", "principal@example.com", school_id)
    assert admin["is_active"] is True


def test_demo_flag_is_stored(service_db, fake_auth, db):
    school_id, _ = run(service_db, fake_auth, school_code="DEMO", is_demo=True)
    assert db.execute("select is_demo from public.schools where id = %s", [school_id]).fetchone()["is_demo"] is True


def test_refuses_when_the_school_already_has_an_administrator(service_db, fake_auth, db):
    run(service_db, fake_auth)
    with pytest.raises(ConflictError):
        run(service_db, fake_auth, email="second@example.com")
    assert db.execute("select count(*) as n from public.profiles where role = 'admin'").fetchone()["n"] == 1


def test_can_add_the_first_admin_to_an_existing_school_without_one(service_db, fake_auth, db):
    existing = create_school(db, "Existing School", "GVS")
    school_id, _ = run(service_db, fake_auth)
    assert school_id == existing


def test_rejects_short_passwords_before_touching_anything(service_db, fake_auth, db):
    with pytest.raises(ValueError, match="at least"):
        run(service_db, fake_auth, password="short")
    assert fake_auth.created == []
    assert db.execute("select count(*) as n from public.schools").fetchone()["n"] == 0


def test_failure_rolls_back_the_new_school_and_login(service_db, fake_auth, db):
    other_school = create_school(db, "Other", "OTHER")
    clash = create_user(db, other_school, full_name="Existing Person")
    fake_auth.force_user_id = clash  # profile insert will fail: that id already has a profile

    with pytest.raises(Exception):  # noqa: B017, PT011  (translated to a 409 by the API layer)
        run(service_db, fake_auth)

    assert fake_auth.deleted == [clash]
    assert db.execute("select count(*) as n from public.schools where code = 'GVS'").fetchone()["n"] == 0


def test_public_signup_refuses_an_existing_school(service_db, fake_auth):
    run(service_db, fake_auth, school_code="TAKEN", email="first@example.com")
    with pytest.raises(ConflictError):
        run(service_db, fake_auth, school_code="TAKEN", email="second@example.com", new_school_only=True)


def test_register_school_endpoint_is_off_by_default(client):
    body = {
        "school_name": "Hill School",
        "school_code": "HILL",
        "full_name": "Sara Ali",
        "email": "sara@example.com",
        "password": "a-long-enough-password",
    }
    response = client.post("/api/v1/auth/register-school", json=body)
    assert response.status_code == 403
