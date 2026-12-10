"""Schemas shared by every module."""

from __future__ import annotations

from typing import Annotated, Any, Generic, TypeVar

from fastapi import Query
from pydantic import BaseModel, Field, StringConstraints

T = TypeVar("T")

# Names and free text: trimmed, with sane limits matching the database CHECK constraints.
PersonName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
PHONE_PATTERN = r"^\+?[0-9 ()-]{7,20}$"


class ErrorBody(BaseModel):
    code: str
    message: str
    details: Any | None = None


class ErrorResponse(BaseModel):
    error: ErrorBody


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int = Field(ge=0, description="Total rows matching the filters, across all pages.")
    page: int = Field(ge=1)
    page_size: int = Field(ge=1)


class PageParams:
    """Dependency: ?page=1&page_size=20."""

    def __init__(
        self,
        page: int = Query(1, ge=1, description="1-based page number"),
        page_size: int = Query(20, ge=1, le=100, description="Rows per page (max 100)"),
    ) -> None:
        self.page = page
        self.page_size = page_size

    @property
    def start(self) -> int:
        return (self.page - 1) * self.page_size

    @property
    def end(self) -> int:
        """Inclusive end index, as PostgREST ranges expect."""
        return self.start + self.page_size - 1


# Documented on every protected route so Swagger shows the error shape.
COMMON_ERRORS: dict[int | str, dict[str, Any]] = {
    401: {"model": ErrorResponse, "description": "Missing, invalid or expired token"},
    403: {"model": ErrorResponse, "description": "Not allowed for this role or account"},
}
