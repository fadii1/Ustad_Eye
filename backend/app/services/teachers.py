"""Teacher account management (administrators only).

Authorization is enforced twice: the endpoint requires the admin role, and every read and
update goes through a user-scoped client, so RLS confines the administrator to their school.
The service role is used only for what RLS deliberately forbids: creating profiles and
changing must_change_password.
"""

from __future__ import annotations

import logging
from typing import Any
from uuid import UUID

from postgrest import SyncPostgrestClient
from postgrest.exceptions import APIError

from app.core.errors import NotFoundError, UnprocessableError
from app.db.admin_client import SupabaseAuthAdmin
from app.db.pagination import fetch_page
from app.schemas.common import PageParams
from app.schemas.teachers import (
    PasswordResetResult,
    TeacherCreate,
    TeacherCreated,
    TeacherOut,
    TeacherUpdate,
)
from app.services.passwords import generate_temporary_password

logger = logging.getLogger(__name__)

TEACHER_COLUMNS = "id,email,full_name,phone,is_active,must_change_password,created_at"


def quote_filter_value(value: str) -> str:
    """Quote a user-supplied value for use inside a PostgREST filter expression.

    Without quoting, a comma or parenthesis in a search box could inject extra filter
    conditions into the 'or=(...)' expression.
    """
    escaped = value.replace("\\", "\\\\").replace('"', '\\"')
    return f'"{escaped}"'


class TeacherService:
    def __init__(
        self,
        *,
        actor_id: UUID,
        actor_school_id: UUID,
        db: SyncPostgrestClient,
        service_db: SyncPostgrestClient,
        auth_admin: SupabaseAuthAdmin,
        frontend_url: str,
    ) -> None:
        self._actor_id = actor_id
        self._school_id = actor_school_id
        self._db = db
        self._service_db = service_db
        self._auth = auth_admin
        self._redirect_to = f"{frontend_url.rstrip('/')}/set-password"

    # ------------------------------------------------------------------ reads
    def list(
        self, *, search: str | None, is_active: bool | None, page: PageParams
    ) -> tuple[list[TeacherOut], int]:
        term = (search or "").strip()
        pattern = quote_filter_value(f"*{term}*") if term else None

        def build_query():
            query = (
                self._db.from_("profiles")
                .select(TEACHER_COLUMNS, count="exact")  # type: ignore[arg-type]
                .eq("role", "teacher")
            )
            if is_active is not None:
                query = query.eq("is_active", is_active)
            if pattern:
                query = query.or_(f"full_name.ilike.{pattern},email.ilike.{pattern}")
            return query.order("full_name")

        rows, total = fetch_page(build_query, page)
        return [TeacherOut.model_validate(row) for row in rows], total

    def get(self, teacher_id: UUID) -> TeacherOut:
        rows = (
            self._db.from_("profiles")
            .select(TEACHER_COLUMNS)
            .eq("id", str(teacher_id))
            .eq("role", "teacher")
            .limit(1)
            .execute()
            .data
        )
        if not rows:
            raise NotFoundError("Teacher not found.")
        return TeacherOut.model_validate(rows[0])

    # ----------------------------------------------------------------- create
    def create(self, payload: TeacherCreate) -> TeacherCreated:
        temporary_password: str | None = None
        if payload.onboarding == "temporary_password":
            temporary_password = generate_temporary_password()
            user_id = self._auth.create_user(
                payload.email, temporary_password, full_name=payload.full_name
            )
        else:
            user_id = self._auth.invite_user(
                payload.email, full_name=payload.full_name, redirect_to=self._redirect_to
            )

        try:
            rows = (
                self._service_db.from_("profiles")
                .insert(
                    {
                        "id": str(user_id),
                        "school_id": str(self._school_id),
                        "role": "teacher",
                        "full_name": payload.full_name,
                        "email": payload.email,
                        "phone": payload.phone,
                        "must_change_password": True,
                    }
                )
                .execute()
                .data
            )
        except Exception:
            # Do not leave a login without a profile behind.
            self._rollback_auth_user(user_id)
            raise

        return TeacherCreated(
            **TeacherOut.model_validate(rows[0]).model_dump(),
            temporary_password=temporary_password,
        )

    def _rollback_auth_user(self, user_id: UUID) -> None:
        try:
            self._auth.delete_user(user_id)
        except Exception:
            logger.error("Could not remove auth user %s after a failed profile insert", user_id)

    # ----------------------------------------------------------------- update
    def update(self, teacher_id: UUID, payload: TeacherUpdate) -> TeacherOut:
        changes: dict[str, Any] = payload.model_dump(exclude_unset=True)
        if "is_active" in changes and teacher_id == self._actor_id:
            raise UnprocessableError(
                "You cannot change the status of your own account.", code="cannot_change_own_status"
            )

        current = self.get(teacher_id)
        status_changed = "is_active" in changes and changes["is_active"] != current.is_active

        if status_changed:
            # Ban first: a deactivated teacher must not be able to refresh their session.
            self._auth.set_banned(teacher_id, banned=not changes["is_active"])

        try:
            rows = (
                self._db.from_("profiles")
                .update(changes)
                .eq("id", str(teacher_id))
                .eq("role", "teacher")
                .execute()
                .data
            )
        except APIError:
            self._restore_ban(teacher_id, status_changed, current.is_active)
            raise
        if not rows:
            self._restore_ban(teacher_id, status_changed, current.is_active)
            raise NotFoundError("Teacher not found.")
        return TeacherOut.model_validate(rows[0])

    def _restore_ban(self, teacher_id: UUID, status_changed: bool, was_active: bool) -> None:
        if not status_changed:
            return
        try:
            self._auth.set_banned(teacher_id, banned=not was_active)
        except Exception:
            logger.error("Could not restore the sign-in state of user %s after a failed update", teacher_id)

    # --------------------------------------------------------- password reset
    def reset_password(self, teacher_id: UUID, mode: str) -> PasswordResetResult:
        teacher = self.get(teacher_id)
        if not teacher.is_active:
            raise UnprocessableError(
                "This account is deactivated. Reactivate it before resetting the password.",
                code="account_inactive",
            )

        if mode == "email":
            self._auth.send_password_reset(teacher.email, redirect_to=self._redirect_to)
            return PasswordResetResult(mode="email")

        password = generate_temporary_password()
        self._auth.set_password(teacher_id, password)
        self._service_db.from_("profiles").update({"must_change_password": True}).eq(
            "id", str(teacher_id)
        ).execute()
        return PasswordResetResult(mode="temporary_password", temporary_password=password)
