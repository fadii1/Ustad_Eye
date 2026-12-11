from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.common import Page

YEAR_PATTERN = r"^20[0-9]{2}(-[0-9]{2,4})?$"


def _blank_to_none(value: object) -> object:
    if isinstance(value, str):
        return value.strip() or None
    return value


class ClassCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Annotated[str, Field(min_length=1, max_length=80, examples=["Grade 8"])]
    section: Annotated[str | None, Field(max_length=20, examples=["A"])] = None
    academic_year: Annotated[str, Field(pattern=YEAR_PATTERN, examples=["2026-2027"])]

    _clean = field_validator("name", "section", "academic_year", mode="before")(_blank_to_none)

    @field_validator("name")
    @classmethod
    def _name_present(cls, value: str | None) -> str:
        if not value:
            raise ValueError("Enter a class name.")
        return value

    @field_validator("academic_year")
    @classmethod
    def _year_present(cls, value: str | None) -> str:
        if not value:
            raise ValueError("Enter the academic year, for example 2026-2027.")
        return value


class ClassUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Annotated[str | None, Field(min_length=1, max_length=80)] = None
    section: Annotated[str | None, Field(max_length=20)] = None
    academic_year: Annotated[str | None, Field(pattern=YEAR_PATTERN)] = None

    _clean = field_validator("name", "section", "academic_year", mode="before")(_blank_to_none)

    @model_validator(mode="after")
    def _check(self) -> ClassUpdate:
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        for field_name in ("name", "academic_year"):
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"{field_name.replace('_', ' ')} cannot be empty.")
        return self


class TeacherAssignment(BaseModel):
    """Replaces the whole teacher list of a class."""

    model_config = ConfigDict(extra="forbid")

    teacher_ids: list[UUID] = Field(default_factory=list, max_length=50)


class TeacherClassAssignment(BaseModel):
    """Replaces the whole class list of a teacher."""

    model_config = ConfigDict(extra="forbid")

    class_ids: list[UUID] = Field(default_factory=list, max_length=100)


class ClassTeacherOut(BaseModel):
    id: UUID
    full_name: str


class ClassOut(BaseModel):
    id: UUID
    name: str
    section: str | None
    academic_year: str
    label: str
    student_count: int
    teachers: list[ClassTeacherOut]
    created_at: datetime | None = None
    updated_at: datetime | None = None


class ClassPage(Page[ClassOut]):
    pass


def class_label(name: str, section: str | None) -> str:
    return f"{name} / {section}" if section else name


def parse_embedded_count(value: Any) -> int:
    """PostgREST returns an embedded aggregate as [{"count": n}]."""
    if isinstance(value, list) and value:
        return int(value[0].get("count", 0))
    if isinstance(value, dict):
        return int(value.get("count", 0))
    return 0


class ClassOption(BaseModel):
    """A class a teacher may choose. Names only, never students."""

    id: UUID
    name: str
    section: str | None
    academic_year: str
    label: str
    mine: bool
