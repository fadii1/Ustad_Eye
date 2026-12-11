from __future__ import annotations

from fastapi import APIRouter, Depends, Response, status
from postgrest import SyncPostgrestClient

from app.api.deps import CurrentUser, get_auth_admin, get_current_user, get_service_db
from app.core.config import Settings, get_settings
from app.core.errors import ForbiddenError
from app.db.admin_client import SupabaseAuthAdmin
from app.schemas.auth import MeOut, RegisterSchoolIn, RegisterSchoolOut, SchoolOut
from app.schemas.common import COMMON_ERRORS
from app.services.bootstrap import bootstrap_admin

router = APIRouter(prefix="/auth", tags=["Authentication"], responses=COMMON_ERRORS)


@router.get("/me", response_model=MeOut, summary="Who am I?")
def read_me(user: CurrentUser = Depends(get_current_user)) -> MeOut:
    """Return the signed-in user's profile, role and school.

    The frontend calls this right after login to decide which pages to show.
    """
    return MeOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        must_change_password=user.must_change_password,
        school=SchoolOut(id=user.school_id, name=user.school_name, is_demo=user.school_is_demo),
    )


@router.post(
    "/me/password-changed",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Clear the 'must change password' flag",
)
def password_changed(
    user: CurrentUser = Depends(get_current_user),
    service_db: SyncPostgrestClient = Depends(get_service_db),
) -> Response:
    """Called by the app after the user sets a new password with Supabase Auth.

    The flag is a usability nudge, not a security control: the password itself is
    changed by Supabase Auth, which this API never sees.
    """
    service_db.from_("profiles").update({"must_change_password": False}).eq(
        "id", str(user.id)
    ).execute()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/register-school",
    response_model=RegisterSchoolOut,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new school and its administrator",
)
def register_school(
    body: RegisterSchoolIn,
    settings: Settings = Depends(get_settings),
    service_db: SyncPostgrestClient = Depends(get_service_db),
    auth_admin: SupabaseAuthAdmin = Depends(get_auth_admin),
) -> RegisterSchoolOut:
    """Public sign-up. Creates a NEW school only; it can never add an admin to an existing one.

    Teachers are still created by that school's administrator.
    """
    if not settings.allow_school_signup:
        raise ForbiddenError("School sign-up is turned off.", code="signup_disabled")
    school_id, _ = bootstrap_admin(
        service_db,
        auth_admin,
        school_name=body.school_name,
        school_code=body.school_code,
        email=body.email,
        full_name=body.full_name,
        password=body.password,
        new_school_only=True,
    )
    return RegisterSchoolOut(school_id=school_id)
