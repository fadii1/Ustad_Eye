"""Fixtures for end-to-end API tests.

The stack under test is real: FastAPI -> PostgREST -> PostgreSQL with the project's
migrations and RLS. Only Supabase Auth (GoTrue) is replaced by a fake that writes to
auth.users, because it is an external service.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterator
from datetime import date, timedelta
from types import SimpleNamespace
from typing import Any

import psycopg
import pytest
from fastapi.testclient import TestClient

from app.api.deps import get_auth_admin
from app.core.config import Settings
from app.core.errors import ConflictError
from app.main import create_app
from tests.helpers import (
    TEST_JWT_SECRET,
    TEST_SUPABASE_URL,
    anon_key,
    assign_teacher,
    create_class,
    create_school,
    create_student,
    create_user,
    make_jwt,
    service_role_key,
)


class FakeAuthAdmin:
    """Stands in for Supabase Auth's admin API and records what the backend asked for."""

    def __init__(self, conn: psycopg.Connection) -> None:
        self._conn = conn
        self.created: list[dict[str, Any]] = []
        self.invited: list[dict[str, Any]] = []
        self.deleted: list[uuid.UUID] = []
        self.bans: list[tuple[uuid.UUID, bool]] = []
        self.passwords: list[tuple[uuid.UUID, str]] = []
        self.reset_emails: list[dict[str, str]] = []
        self.force_user_id: uuid.UUID | None = None  # simulate an id that will clash later
        self.fail_ban: Exception | None = None

    def _insert_user(self, email: str) -> uuid.UUID:
        if self.force_user_id is not None:
            return self.force_user_id
        exists = self._conn.execute("select 1 from auth.users where email = %s", [email]).fetchone()
        if exists:
            raise ConflictError("An account with this email address already exists.")
        row = self._conn.execute(
            "insert into auth.users (email) values (%s) returning id", [email]
        ).fetchone()
        return row["id"]

    def create_user(self, email: str, password: str, *, full_name: str) -> uuid.UUID:
        user_id = self._insert_user(email)
        self.created.append({"id": user_id, "email": email, "password": password, "full_name": full_name})
        return user_id

    def invite_user(self, email: str, *, full_name: str, redirect_to: str) -> uuid.UUID:
        user_id = self._insert_user(email)
        self.invited.append({"id": user_id, "email": email, "redirect_to": redirect_to})
        return user_id

    def delete_user(self, user_id: uuid.UUID) -> None:
        self.deleted.append(user_id)
        if self.force_user_id is None:
            self._conn.execute("delete from auth.users where id = %s", [user_id])

    def set_banned(self, user_id: uuid.UUID, *, banned: bool) -> None:
        if self.fail_ban:
            raise self.fail_ban
        self.bans.append((user_id, banned))

    def set_password(self, user_id: uuid.UUID, password: str) -> None:
        self.passwords.append((user_id, password))

    def send_password_reset(self, email: str, *, redirect_to: str) -> None:
        self.reset_emails.append({"email": email, "redirect_to": redirect_to})


@pytest.fixture
def settings(postgrest_url: str) -> Settings:
    return Settings(
        _env_file=None,
        environment="test",
        supabase_url=TEST_SUPABASE_URL,
        supabase_rest_url=postgrest_url,
        supabase_anon_key=anon_key(),
        supabase_service_role_key=service_role_key(),
        supabase_jwt_secret=TEST_JWT_SECRET,
        cors_origins="http://localhost:5173",
        frontend_url="http://localhost:5173",
        log_level="WARNING",
    )


@pytest.fixture
def fake_auth(db: psycopg.Connection) -> FakeAuthAdmin:
    return FakeAuthAdmin(db)


@pytest.fixture
def client(settings: Settings, fake_auth: FakeAuthAdmin) -> Iterator[TestClient]:
    app = create_app(settings)
    app.dependency_overrides[get_auth_admin] = lambda: fake_auth
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def world(db: psycopg.Connection) -> SimpleNamespace:
    """Two schools, each with an administrator, teachers, classes and students."""
    school_a = create_school(db, "School A", "SCHOOL-A")
    school_b = create_school(db, "School B", "SCHOOL-B", is_demo=True)

    admin_a = create_user(db, school_a, role="admin", full_name="Admin Alpha", email="admin.a@example.com")
    teacher_1 = create_user(db, school_a, full_name="Sana Malik", email="sana@example.com", phone="+92 300 1111111")
    teacher_2 = create_user(db, school_a, full_name="Bilal Ahmed", email="bilal@example.com")
    teacher_3 = create_user(db, school_a, full_name="Zara Khan", email="zara@example.com", is_active=False)
    admin_b = create_user(db, school_b, role="admin", full_name="Admin Beta", email="admin.b@example.com")
    teacher_b = create_user(db, school_b, full_name="Omar Farooq", email="omar@example.com")

    class_a1 = create_class(db, school_a, name="Grade 8", section="A")
    class_a2 = create_class(db, school_a, name="Grade 9", section=None)
    class_b1 = create_class(db, school_b, name="Grade 8", section="A")
    assign_teacher(db, class_a1, teacher_1)
    assign_teacher(db, class_b1, teacher_b)

    student_1 = create_student(
        db, school_a, class_id=class_a1, full_name="Ali Hassan", roll_number="01",
        guardian_name="Hassan Raza", guardian_email="HASSAN@example.com",
    )
    student_2 = create_student(db, school_a, class_id=class_a2, full_name="Bina Tariq", roll_number="02")
    student_unassigned = create_student(db, school_a, full_name="Unassigned Uma")
    student_b = create_student(db, school_b, class_id=class_b1, full_name="Other School Omar", roll_number="01")

    today = date.today()
    attendance_1 = db.execute(
        "insert into public.attendance_records (student_id, attendance_date, status, recorded_by) "
        "values (%s, %s, 'present', %s) returning id",
        [student_1, today, teacher_1],
    ).fetchone()["id"]
    attendance_2 = db.execute(
        "insert into public.attendance_records (student_id, attendance_date, status, recorded_by) "
        "values (%s, %s, 'late', %s) returning id",
        [student_2, today, admin_a],
    ).fetchone()["id"]
    academic_1 = db.execute(
        "insert into public.academic_records "
        "(student_id, subject, assessment_type, title, score, max_score, assessed_on, recorded_by) "
        "values (%s, 'Math', 'quiz', 'Week 1 Quiz', 8, 10, %s, %s) returning id",
        [student_1, today, teacher_1],
    ).fetchone()["id"]
    academic_2 = db.execute(
        "insert into public.academic_records "
        "(student_id, subject, assessment_type, title, score, max_score, assessed_on, recorded_by) "
        "values (%s, 'Science', 'test', 'Midterm', 45, 50, %s, %s) returning id",
        [student_2, today - timedelta(days=3), admin_a],
    ).fetchone()["id"]
    fee_1 = db.execute(
        "insert into public.fee_records "
        "(student_id, fee_month, amount_due, amount_paid, due_date, recorded_by) "
        "values (%s, date_trunc('month', %s::date), 5000, 0, %s, %s) returning id",
        [student_1, today, today + timedelta(days=5), teacher_1],
    ).fetchone()["id"]
    fee_2 = db.execute(
        "insert into public.fee_records "
        "(student_id, fee_month, amount_due, amount_paid, due_date, recorded_by) "
        "values (%s, date_trunc('month', %s::date), 5000, 5000, %s, %s) returning id",
        [student_2, today - timedelta(days=30), today - timedelta(days=25), admin_a],
    ).fetchone()["id"]

    return SimpleNamespace(
        school_a=school_a,
        school_b=school_b,
        admin_a=admin_a,
        teacher_1=teacher_1,
        teacher_2=teacher_2,
        teacher_3=teacher_3,
        admin_b=admin_b,
        teacher_b=teacher_b,
        class_a1=class_a1,
        class_a2=class_a2,
        class_b1=class_b1,
        student_1=student_1,
        student_2=student_2,
        student_unassigned=student_unassigned,
        student_b=student_b,
        attendance_1=attendance_1,
        attendance_2=attendance_2,
        academic_1=academic_1,
        academic_2=academic_2,
        fee_1=fee_1,
        fee_2=fee_2,
        today=today,
    )


def bearer(user_id: uuid.UUID | str | None, **kwargs: Any) -> dict[str, str]:
    return {"Authorization": f"Bearer {make_jwt(user_id, **kwargs)}"}
