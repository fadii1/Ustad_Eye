from __future__ import annotations

from typing import Literal
from uuid import UUID

from pydantic import BaseModel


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
