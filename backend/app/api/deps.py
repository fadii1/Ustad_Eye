"""FastAPI dependencies: who is calling, and what are they allowed to do."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Literal
from uuid import UUID

import httpx
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from postgrest import SyncPostgrestClient

from app.core.config import Settings, get_settings
from app.core.errors import ForbiddenError, UnauthorizedError
from app.core.security import TokenVerifier
from app.db.admin_client import SupabaseAuthAdmin, create_service_client
from app.db.clients import create_user_client, get_http_client
from app.services.academic import AcademicService
from app.services.attendance import AttendanceService
from app.services.classes import ClassService
from app.services.fees import FeeService
from app.services.interventions import InterventionService
from app.services.risk import RiskService
from app.services.students import StudentService
from app.services.teachers import TeacherService

Role = Literal["admin", "teacher"]

bearer_scheme = HTTPBearer(
    auto_error=False,
    description="Supabase access token of the signed-in user.",
)

_PROFILE_SELECT = (
    "id,email,full_name,role,school_id,is_active,must_change_password,schools(id,name,is_demo)"
)


@dataclass(frozen=True)
class CurrentUser:
    id: UUID
    email: str
    full_name: str
    role: Role
    school_id: UUID
    school_name: str
    school_is_demo: bool
    must_change_password: bool
    access_token: str = field(repr=False)  # never print or log the token


def get_verifier(request: Request) -> TokenVerifier:
    """The app-wide verifier (created in create_app so its JWKS key cache is reused)."""
    return request.app.state.token_verifier  # type: ignore[no-any-return]


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    verifier: TokenVerifier = Depends(get_verifier),
    settings: Settings = Depends(get_settings),
    http: httpx.Client = Depends(get_http_client),
) -> CurrentUser:
    """Authenticate the request and load the caller's profile.

    1. Verify the token's signature, expiry, audience and issuer.
    2. Load the profile as the user (RLS lets everyone read their own row).
    3. Reject accounts that have no profile or were deactivated.
    The role comes from the profiles table, never from anything the user can edit.
    """
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise UnauthorizedError("Please sign in to continue.")

    token = credentials.credentials
    claims = verifier.verify(token)

    rows = (
        create_user_client(settings, http, token)
        .from_("profiles")
        .select(_PROFILE_SELECT)
        .eq("id", str(claims.user_id))
        .limit(1)
        .execute()
        .data
    )
    if not rows:
        raise ForbiddenError(
            "Your account is not set up for this application. Please contact your administrator.",
            code="no_profile",
        )
    row = rows[0]
    if not row["is_active"]:
        raise ForbiddenError(
            "Your account has been deactivated. Please contact your administrator.",
            code="account_disabled",
        )
    school = row.get("schools")
    if not school:
        raise ForbiddenError(
            "Your school record could not be loaded. Please contact your administrator.",
            code="no_school",
        )

    return CurrentUser(
        id=UUID(row["id"]),
        email=row["email"],
        full_name=row["full_name"],
        role=row["role"],
        school_id=UUID(row["school_id"]),
        school_name=school["name"],
        school_is_demo=school["is_demo"],
        must_change_password=row["must_change_password"],
        access_token=token,
    )


def require_role(*allowed: Role) -> Callable[[CurrentUser], CurrentUser]:
    """Dependency factory: `Depends(require_role("admin"))`."""

    def checker(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
        if user.role not in allowed:
            raise ForbiddenError("You do not have permission to do that.", code="insufficient_role")
        return user

    return checker


require_admin = require_role("admin")
require_teacher = require_role("teacher")
require_staff = require_role("admin", "teacher")


def get_user_db(
    user: CurrentUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    http: httpx.Client = Depends(get_http_client),
) -> SyncPostgrestClient:
    """Data API client acting as the signed-in user (RLS applies)."""
    return create_user_client(settings, http, user.access_token)


def get_service_db(
    settings: Settings = Depends(get_settings),
    http: httpx.Client = Depends(get_http_client),
) -> SyncPostgrestClient:
    """Data API client that BYPASSES RLS. Only add to endpoints that already require a role."""
    return create_service_client(settings, http)


def get_auth_admin(
    settings: Settings = Depends(get_settings),
    http: httpx.Client = Depends(get_http_client),
) -> SupabaseAuthAdmin:
    return SupabaseAuthAdmin(settings, http)


def get_teacher_service(
    admin: CurrentUser = Depends(require_admin),
    db: SyncPostgrestClient = Depends(get_user_db),
    service_db: SyncPostgrestClient = Depends(get_service_db),
    auth_admin: SupabaseAuthAdmin = Depends(get_auth_admin),
    settings: Settings = Depends(get_settings),
) -> TeacherService:
    return TeacherService(
        actor_id=admin.id,
        actor_school_id=admin.school_id,
        db=db,
        service_db=service_db,
        auth_admin=auth_admin,
        frontend_url=settings.frontend_url,
    )


def get_class_service(
    user: CurrentUser = Depends(require_staff),
    db: SyncPostgrestClient = Depends(get_user_db),
) -> ClassService:
    """Read access for both roles. RLS limits teachers to their assigned classes."""
    return ClassService(db, school_id=user.school_id)


def get_admin_class_service(
    user: CurrentUser = Depends(require_admin),
    db: SyncPostgrestClient = Depends(get_user_db),
) -> ClassService:
    return ClassService(db, school_id=user.school_id)


def get_student_service(
    user: CurrentUser = Depends(get_current_user),
    db: SyncPostgrestClient = Depends(get_user_db),
) -> StudentService:
    """Read for teachers, read/write for admins. RLS enforces both; endpoints add role checks."""
    return StudentService(db, school_id=user.school_id)


def get_admin_student_service(
    user: CurrentUser = Depends(require_admin),
    db: SyncPostgrestClient = Depends(get_user_db),
) -> StudentService:
    return StudentService(db, school_id=user.school_id)


def get_attendance_service(
    user: CurrentUser = Depends(require_staff),
    db: SyncPostgrestClient = Depends(get_user_db),
) -> AttendanceService:
    return AttendanceService(db, actor_id=user.id)


def get_academic_service(
    user: CurrentUser = Depends(require_staff),
    db: SyncPostgrestClient = Depends(get_user_db),
) -> AcademicService:
    return AcademicService(db, actor_id=user.id)


def get_fee_service(
    user: CurrentUser = Depends(require_staff),
    db: SyncPostgrestClient = Depends(get_user_db),
) -> FeeService:
    return FeeService(db, actor_id=user.id)


def get_intervention_service(
    user: CurrentUser = Depends(require_staff),
    db: SyncPostgrestClient = Depends(get_user_db),
) -> InterventionService:
    return InterventionService(db, actor_id=user.id)


def get_risk_service(
    user: CurrentUser = Depends(require_staff),
    db: SyncPostgrestClient = Depends(get_user_db),
    service_db: SyncPostgrestClient = Depends(get_service_db),
) -> RiskService:
    return RiskService(db, service_db, school_id=user.school_id, actor_id=user.id)
