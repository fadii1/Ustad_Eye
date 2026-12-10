"""Paged reads through PostgREST."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from postgrest.exceptions import APIError

from app.schemas.common import PageParams

# PostgREST answers "offset is past the last row" with an error instead of an empty list.
_RANGE_NOT_SATISFIABLE = "PGRST103"


def fetch_page(build_query: Callable[[], Any], page: PageParams) -> tuple[list[dict[str, Any]], int]:
    """Return (rows, total) for one page.

    `build_query` must return a NEW query builder each call, already selecting with
    count="exact" and carrying all filters and ordering. Asking for a page beyond the end
    returns no rows and the correct total, so the UI can show "no results on this page".
    """
    try:
        response = build_query().range(page.start, page.end).execute()
        return list(response.data), response.count or 0
    except APIError as exc:
        if exc.code != _RANGE_NOT_SATISFIABLE:
            raise
        response = build_query().range(0, 0).execute()
        return [], response.count or 0
