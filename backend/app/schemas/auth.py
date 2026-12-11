from __future__ import annotations

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class SchoolOut(BaseModel):
    id: UUID
    name: str
    is_demo: bool


class MeOut(BaseModel):
    id: UUID
    email: str
    full_name: str
    role: Literal["admin", "teacher"]
    must_change_password: bool
    school: SchoolOut


class RegisterSchoolIn(BaseModel):
    # Reject unknown keys such as 'role' or 'school_id' instead of silently dropping them.
    model_config = ConfigDict(extra="forbid")

    school_name: str = Field(min_length=2, max_length=120)
    school_code: str = Field(pattern=r"^[A-Za-z0-9_-]{2,30}$", description="Short unique code, e.g. GVS-LHR")
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)

    @field_validator("school_name", "full_name")
    @classmethod
    def _strip(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 2:
            raise ValueError("Must be at least 2 characters.")
        return value

    @field_validator("email")
    @classmethod
    def _lowercase_email(cls, value: str) -> str:
        return value.lower()


class RegisterSchoolOut(BaseModel):
    school_id: UUID
