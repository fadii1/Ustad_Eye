"""Shared helpers for tests: token minting and database seeding."""

from __future__ import annotations

import json
import time
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

import jwt
import psycopg

# 64 characters. PyJWT warns about HS256 keys shorter than 32 bytes.
TEST_JWT_SECRET = "unit-test-jwt-secret-0123456789-0123456789-0123456789-abcdef"
TEST_SUPABASE_URL = "http://supabase.test"
TEST_ISSUER = f"{TEST_SUPABASE_URL}/auth/v1"


def make_jwt(
    sub: uuid.UUID | str | None = None,
    *,
    role: str = "authenticated",
    email: str | None = None,
    secret: str = TEST_JWT_SECRET,
    audience: str | None = "authenticated",
    issuer: str | None = TEST_ISSUER,
    expires_in: int = 3600,
    algorithm: str = "HS256",
    headers: dict[str, Any] | None = None,
    extra: dict[str, Any] | None = None,
) -> str:
    """Create a JWT shaped like the ones Supabase Auth issues."""
    now = int(time.time())
    claims: dict[str, Any] = {"role": role, "iat": now, "exp": now + expires_in}
    if sub is not None:
        claims["sub"] = str(sub)
    if email is not None:
        claims["email"] = email
    if audience is not None:
        claims["aud"] = audience
    if issuer is not None:
        claims["iss"] = issuer
    claims.update(extra or {})
    return jwt.encode(claims, secret, algorithm=algorithm, headers=headers)


def service_role_key() -> str:
    """A token PostgREST maps to the service_role database role (no sub, like Supabase's key)."""
    return make_jwt(None, role="service_role", audience=None, issuer="supabase", expires_in=86400)


def anon_key() -> str:
    return make_jwt(None, role="anon", audience=None, issuer="supabase", expires_in=86400)


# ---------------------------------------------------------------------------
# Database seeding (run as the superuser, bypassing RLS)
# ---------------------------------------------------------------------------
def create_school(
    conn: psycopg.Connection,
    name: str = "Test School",
    code: str | None = None,
    is_demo: bool = False,
) -> uuid.UUID:
    code = code or f"S{uuid.uuid4().hex[:8]}"
    row = conn.execute(
        "insert into public.schools (name, code, is_demo) values (%s, %s, %s) returning id",
        [name, code, is_demo],
    ).fetchone()
    return _first(row)


def create_user(
    conn: psycopg.Connection,
    school_id: uuid.UUID,
    *,
    role: str = "teacher",
    email: str | None = None,
    full_name: str = "Test User",
    is_active: bool = True,
    must_change_password: bool = False,
    phone: str | None = None,
) -> uuid.UUID:
    """Insert an auth user and its profile, returning the user id."""
    email = email or f"user-{uuid.uuid4().hex[:10]}@example.com"
    user_id = _first(
        conn.execute("insert into auth.users (email) values (%s) returning id", [email]).fetchone()
    )
    conn.execute(
        """
        insert into public.profiles
          (id, school_id, role, full_name, email, phone, is_active, must_change_password)
        values (%s, %s, %s, %s, %s, %s, %s, %s)
        """,
        [user_id, school_id, role, full_name, email, phone, is_active, must_change_password],
    )
    return user_id


def _first(row: Any) -> Any:
    if row is None:
        raise AssertionError("expected a row")
    return row["id"] if isinstance(row, dict) else row[0]


@contextmanager
def acting_as(
    conn: psycopg.Connection,
    user_id: uuid.UUID | None,
    role: str = "authenticated",
) -> Iterator[psycopg.Connection]:
    """Run statements the way PostgREST would for a signed-in user.

    PostgREST switches to the role named in the JWT and exposes the claims via
    request.jwt.claims. RLS policies and auth.uid() read them. The transaction is
    rolled back on exit so tests never leak state into each other.
    """
    claims = {"role": role}
    if user_id is not None:
        claims["sub"] = str(user_id)
    with conn.transaction(force_rollback=True):
        conn.execute(f"set local role {role}")
        conn.execute("select set_config('request.jwt.claims', %s, true)", [json.dumps(claims)])
        yield conn


def create_class(
    conn: psycopg.Connection,
    school_id: uuid.UUID,
    *,
    name: str = "Grade 8",
    section: str | None = "A",
    academic_year: str = "2026-2027",
) -> uuid.UUID:
    row = conn.execute(
        "insert into public.classes (school_id, name, section, academic_year) "
        "values (%s, %s, %s, %s) returning id",
        [school_id, name, section, academic_year],
    ).fetchone()
    return _first(row)


def assign_teacher(conn: psycopg.Connection, class_id: uuid.UUID, teacher_id: uuid.UUID) -> None:
    conn.execute(
        "insert into public.class_teachers (class_id, teacher_id) values (%s, %s)",
        [class_id, teacher_id],
    )


def create_student(
    conn: psycopg.Connection,
    school_id: uuid.UUID,
    *,
    class_id: uuid.UUID | None = None,
    full_name: str = "Test Student",
    roll_number: str | None = None,
    status: str = "active",
    **overrides: Any,
) -> uuid.UUID:
    values: dict[str, Any] = {
        "school_id": school_id,
        "class_id": class_id,
        "full_name": full_name,
        "roll_number": roll_number,
        "gender": "female",
        "guardian_name": "Test Guardian",
        "guardian_phone": "+92 300 9999999",
        "status": status,
    }
    values.update(overrides)
    columns = ", ".join(values)
    placeholders = ", ".join(["%s"] * len(values))
    row = conn.execute(
        f"insert into public.students ({columns}) values ({placeholders}) returning id",  # noqa: S608
        list(values.values()),
    ).fetchone()
    return _first(row)


def create_attendance(
    conn: psycopg.Connection,
    student_id: uuid.UUID,
    recorded_by: uuid.UUID | None = None,
    *,
    day: Any = None,
    status: str = "present",
    remarks: str | None = None,
) -> uuid.UUID:
    row = conn.execute(
        "insert into public.attendance_records (student_id, attendance_date, status, remarks, recorded_by) "
        "values (%s, coalesce(%s, current_date), %s, %s, %s) returning id",
        [student_id, day, status, remarks, recorded_by],
    ).fetchone()
    return _first(row)


def create_academic(
    conn: psycopg.Connection,
    student_id: uuid.UUID,
    recorded_by: uuid.UUID | None = None,
    *,
    subject: str = "Mathematics",
    assessment_type: str = "quiz",
    title: str = "Quiz 1",
    score: float = 8,
    max_score: float = 10,
    assessed_on: Any = None,
) -> uuid.UUID:
    row = conn.execute(
        "insert into public.academic_records "
        "(student_id, subject, assessment_type, title, score, max_score, assessed_on, recorded_by) "
        "values (%s, %s, %s, %s, %s, %s, coalesce(%s, current_date), %s) returning id",
        [student_id, subject, assessment_type, title, score, max_score, assessed_on, recorded_by],
    ).fetchone()
    return _first(row)


def create_fee(
    conn: psycopg.Connection,
    student_id: uuid.UUID,
    recorded_by: uuid.UUID | None = None,
    *,
    fee_month: Any = None,
    amount_due: float = 5000,
    amount_paid: float = 0,
    due_date: Any = None,
) -> uuid.UUID:
    row = conn.execute(
        "insert into public.fee_records "
        "(student_id, fee_month, amount_due, amount_paid, due_date, recorded_by) "
        "values (%s, coalesce(%s, date_trunc('month', current_date)::date), %s, %s, "
        "coalesce(%s, current_date + 10), %s) returning id",
        [student_id, fee_month, amount_due, amount_paid, due_date, recorded_by],
    ).fetchone()
    return _first(row)
