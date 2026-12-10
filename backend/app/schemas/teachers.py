from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.schemas.common import PHONE_PATTERN, PersonName

Onboarding = Literal["invite", "temporary_password"]


def _blank_to_none(value: object) -> object:
    if isinstance(value, str) and not value.strip():
        return None
    return value.strip() if isinstance(value, str) else value


Phone = Annotated[str | None, Field(pattern=PHONE_PATTERN, examples=["+92 300 1234567"])]


class TeacherCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    full_name: PersonName
    phone: Phone = None
    onboarding: Onboarding = Field(
        default="temporary_password",
        description=(
            "'invite' emails a link to set a password (needs custom SMTP in Supabase). "
            "'temporary_password' creates the account now and returns a one-time password to hand over."
        ),
    )

    _clean_phone = field_validator("phone", mode="before")(_blank_to_none)

    @field_validator("email")
    @classmethod
    def _lowercase_email(cls, value: str) -> str:
        return value.lower()


class TeacherUpdate(BaseModel):
    """Only fields that are present are changed."""

    model_config = ConfigDict(extra="forbid")

    full_name: PersonName | None = None
    phone: Phone = None
    is_active: bool | None = None

    _clean_phone = field_validator("phone", mode="before")(_blank_to_none)

    @model_validator(mode="after")
    def _at_least_one_field(self) -> TeacherUpdate:
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        if "full_name" in self.model_fields_set and self.full_name is None:
            raise ValueError("full_name cannot be empty.")
        if "is_active" in self.model_fields_set and self.is_active is None:
            raise ValueError("is_active must be true or false.")
        return self


class TeacherOut(BaseModel):
    id: UUID
    email: str
    full_name: str
    phone: str | None
    is_active: bool
    must_change_password: bool
    created_at: datetime


class TeacherCreated(TeacherOut):
    temporary_password: str | None = Field(
        default=None,
        description="Shown once, only for onboarding='temporary_password'. It is not stored.",
    )


class PasswordResetRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mode: Literal["email", "temporary_password"] = "temporary_password"


class PasswordResetResult(BaseModel):
    mode: Literal["email", "temporary_password"]
    temporary_password: str | None = Field(
        default=None, description="Shown once, only for mode='temporary_password'."
    )
