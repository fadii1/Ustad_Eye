"""First-time setup: create a school and its first administrator."""

from __future__ import annotations

import logging
from uuid import UUID

from postgrest import SyncPostgrestClient

from app.core.errors import ConflictError
from app.db.admin_client import SupabaseAuthAdmin

logger = logging.getLogger(__name__)

MIN_PASSWORD_LENGTH = 12


def bootstrap_admin(
    service_db: SyncPostgrestClient,
    auth_admin: SupabaseAuthAdmin,
    *,
    school_name: str,
    school_code: str,
    email: str,
    full_name: str,
    password: str,
    is_demo: bool = False,
    new_school_only: bool = False,
) -> tuple[UUID, UUID]:
    """Create the school and an administrator. Returns (school_id, admin_user_id).

    Refuses to run if the school already has an administrator, so it cannot be used
    later as a way to mint extra admins. Undoes partial work if a step fails.
    """
    if len(password) < MIN_PASSWORD_LENGTH:
        raise ValueError(f"Password must be at least {MIN_PASSWORD_LENGTH} characters.")

    existing = (
        service_db.from_("schools").select("id").eq("code", school_code).limit(1).execute().data
    )
    created_school = False
    if existing and new_school_only:
        raise ConflictError(f"School code '{school_code}' is already taken. Choose another.")
    if existing:
        school_id = UUID(existing[0]["id"])
        admins = (
            service_db.from_("profiles")
            .select("id")
            .eq("school_id", str(school_id))
            .eq("role", "admin")
            .limit(1)
            .execute()
            .data
        )
        if admins:
            raise ConflictError(f"School '{school_code}' already has an administrator.")
    else:
        school_id = UUID(
            service_db.from_("schools")
            .insert({"name": school_name, "code": school_code, "is_demo": is_demo})
            .execute()
            .data[0]["id"]
        )
        created_school = True

    user_id: UUID | None = None
    try:
        user_id = auth_admin.create_user(email.lower(), password, full_name=full_name)
        service_db.from_("profiles").insert(
            {
                "id": str(user_id),
                "school_id": str(school_id),
                "role": "admin",
                "full_name": full_name,
                "email": email.lower(),
            }
        ).execute()
    except Exception:
        if user_id is not None:
            try:
                auth_admin.delete_user(user_id)
            except Exception:
                logger.error("Could not remove auth user %s after a failed bootstrap", user_id)
        if created_school:
            service_db.from_("schools").delete().eq("id", str(school_id)).execute()
        raise

    return school_id, user_id
