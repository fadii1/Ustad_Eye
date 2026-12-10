from __future__ import annotations

from fastapi import APIRouter, Depends, Response, status
from postgrest import SyncPostgrestClient

from app.api.deps import CurrentUser, get_current_user, get_service_db
from app.schemas.auth import MeOut, SchoolOut
from app.schemas.common import COMMON_ERRORS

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
