from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.common import Page

InterventionStatus = Literal["open", "acknowledged", "resolved", "dismissed"]


class InterventionSet(BaseModel):
    """Record what staff did with the case for one prediction (created on first use)."""

    model_config = ConfigDict(extra="forbid")

    student_id: UUID
    prediction_id: UUID
    status: InterventionStatus
    note: Annotated[str | None, Field(max_length=1000)] = None

    @field_validator("note", mode="before")
    @classmethod
    def blank_note_is_none(cls, value: object) -> object:
        if isinstance(value, str):
            value = value.strip()
            return value or None
        return value


class InterventionOut(BaseModel):
    id: UUID
    student_id: UUID
    prediction_id: UUID
    status: InterventionStatus
    note: str | None
    recorded_by: UUID | None
    created_at: datetime
    updated_at: datetime


class InterventionPage(Page[InterventionOut]):
    pass
