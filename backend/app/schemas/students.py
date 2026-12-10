from __future__ import annotations

from datetime import date, datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    field_validator,
    model_validator,
)

from app.schemas.classes import ClassTeacherOut, class_label
from app.schemas.common import PHONE_PATTERN, Page

Gender = Literal["female", "male", "other"]
StudentStatus = Literal["active", "dropped_out", "transferred", "graduated"]

GUARDIAN_PHONE_PATTERN = PHONE_PATTERN


def _blank_to_none(value: object) -> object:
    if isinstance(value, str):
        return value.strip() or None
    return value


class StudentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: Annotated[str, Field(min_length=2, max_length=120, examples=["Ali Hassan"])]
    gender: Gender
    guardian_name: Annotated[str, Field(min_length=2, max_length=120, examples=["Hassan Raza"])]
    guardian_phone: Annotated[str, Field(pattern=GUARDIAN_PHONE_PATTERN, examples=["+92 300 1234567"])]
    guardian_email: EmailStr | None = None
    class_id: UUID | None = None
    roll_number: Annotated[str | None, Field(max_length=30)] = None
    date_of_birth: date | None = None
    enrollment_date: date | None = None

    _clean = field_validator(
        "full_name", "guardian_name", "guardian_phone", "guardian_email", "roll_number", mode="before"
    )(_blank_to_none)

    @field_validator("guardian_email")
    @classmethod
    def _lowercase_email(cls, value: str | None) -> str | None:
        return value.lower() if value else None

    @field_validator("date_of_birth")
    @classmethod
    def _dob_reasonable(cls, value: date | None) -> date | None:
        _check_dob(value)
        return value

    @field_validator("enrollment_date")
    @classmethod
    def _enrollment_not_future(cls, value: date | None) -> date | None:
        if value and value > date.today():
            raise ValueError("The enrollment date cannot be in the future.")
        return value


class StudentUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: Annotated[str | None, Field(min_length=2, max_length=120)] = None
    gender: Gender | None = None
    guardian_name: Annotated[str | None, Field(min_length=2, max_length=120)] = None
    guardian_phone: Annotated[str | None, Field(pattern=GUARDIAN_PHONE_PATTERN)] = None
    guardian_email: EmailStr | None = None
    roll_number: Annotated[str | None, Field(max_length=30)] = None
    date_of_birth: date | None = None
    enrollment_date: date | None = None

    _clean = field_validator(
        "full_name", "guardian_name", "guardian_phone", "guardian_email", "roll_number", mode="before"
    )(_blank_to_none)

    @model_validator(mode="after")
    def _check_fields(self) -> StudentUpdate:
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        for required in ("full_name", "gender", "guardian_name", "guardian_phone", "enrollment_date"):
            if required in self.model_fields_set and getattr(self, required) is None:
                raise ValueError(f"{required.replace('_', ' ')} cannot be empty.")
        _check_dob(self.date_of_birth)
        if self.enrollment_date and self.enrollment_date > date.today():
            raise ValueError("The enrollment date cannot be in the future.")
        return self

    @field_validator("guardian_email")
    @classmethod
    def _lowercase_email(cls, value: str | None) -> str | None:
        return value.lower() if value else None


class StudentClassChange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    class_id: UUID | None = Field(
        description="Use null to remove the student from their current class."
    )


class StudentStatusChange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: StudentStatus
    status_changed_on: date | None = Field(
        default=None, description="Date the change happened. Defaults to today for non-active statuses."
    )

    @field_validator("status_changed_on")
    @classmethod
    def _not_future(cls, value: date | None) -> date | None:
        if value and value > date.today():
            raise ValueError("The date cannot be in the future.")
        return value


def _check_dob(value: date | None) -> None:
    if value is None:
        return
    today = date.today()
    three_years_ago = date(today.year - 3, today.month, min(today.day, 28))
    hundred_years_ago = date(today.year - 100, today.month, min(today.day, 28))
    if value > three_years_ago:
        raise ValueError("The date of birth must be at least 3 years ago.")
    if value < hundred_years_ago:
        raise ValueError("The date of birth is too far in the past.")


class StudentClassOut(BaseModel):
    id: UUID
    name: str
    section: str | None
    academic_year: str
    label: str


class StudentOut(BaseModel):
    id: UUID
    full_name: str
    gender: Gender
    roll_number: str | None
    class_id: UUID | None
    class_label: str | None
    academic_year: str | None
    guardian_name: str
    guardian_phone: str
    guardian_email: str | None
    date_of_birth: date | None
    enrollment_date: date
    status: StudentStatus
    status_changed_on: date | None
    created_at: datetime | None = None
    updated_at: datetime | None = None


class StudentOverview(StudentOut):
    teachers: list[ClassTeacherOut]
    modules: dict[str, bool] = Field(
        description="Which later modules have data for this student yet (false until they are built)."
    )


class StudentPage(Page[StudentOut]):
    pass


def to_class_out(row: dict[str, Any] | None) -> StudentClassOut | None:
    if not row:
        return None
    return StudentClassOut(
        id=row["id"],
        name=row["name"],
        section=row["section"],
        academic_year=row["academic_year"],
        label=class_label(row["name"], row["section"]),
    )
