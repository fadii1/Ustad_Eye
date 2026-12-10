"""One error shape for the whole API:

    {"error": {"code": "not_found", "message": "...", "details": ...}}

Services raise AppError subclasses. Handlers registered in main.py turn them,
validation errors and unexpected exceptions into that shape.
"""

from __future__ import annotations

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from postgrest.exceptions import APIError
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger(__name__)


class AppError(Exception):
    status_code = 500
    code = "internal_error"

    def __init__(self, message: str, *, details: Any = None, code: str | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.details = details
        if code:
            self.code = code


class BadRequestError(AppError):
    status_code = 400
    code = "bad_request"


class UnauthorizedError(AppError):
    status_code = 401
    code = "unauthorized"


class ForbiddenError(AppError):
    status_code = 403
    code = "forbidden"


class NotFoundError(AppError):
    status_code = 404
    code = "not_found"


class ConflictError(AppError):
    status_code = 409
    code = "conflict"


class UnprocessableError(AppError):
    status_code = 422
    code = "unprocessable"


class UpstreamError(AppError):
    """Supabase (database or auth) failed or is unreachable."""

    status_code = 502
    code = "upstream_error"


class ServiceUnavailableError(AppError):
    status_code = 503
    code = "service_unavailable"


def _body(code: str, message: str, details: Any = None) -> dict[str, Any]:
    return {"error": {"code": code, "message": message, "details": details}}


# PostgREST / PostgreSQL error codes we translate. Anything else becomes a generic 502
# so internal details never leak to the client (they are logged instead).
_PG_CONFLICT = {"23505"}  # unique_violation
_PG_UNPROCESSABLE = {"23502", "23503", "23514", "22P02", "22001", "22003", "22007", "22008"}
_PG_FORBIDDEN = {"42501"}  # insufficient_privilege (RLS / trigger guard)


def translate_postgrest_error(exc: APIError) -> AppError:
    """Map a PostgREST error to an AppError with a safe, human-readable message."""
    code = exc.code or ""
    if code in _PG_FORBIDDEN:
        return ForbiddenError("You do not have permission to do that.")
    if code in _PG_CONFLICT:
        return ConflictError("A record with the same unique value already exists.")
    if code in _PG_UNPROCESSABLE:
        return UnprocessableError("The data was rejected by a database rule.")
    if code in {"PGRST301", "PGRST302", "PGRST303"}:  # JWT problems reported by PostgREST
        return UnauthorizedError("Your session is not valid. Please sign in again.")
    logger.error("Unexpected PostgREST error code=%s message=%s", code, exc.message)
    return UpstreamError("The database request failed. Please try again.")


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def _app_error(_: Request, exc: AppError) -> JSONResponse:
        headers = {"WWW-Authenticate": "Bearer"} if exc.status_code == 401 else None
        return JSONResponse(
            status_code=exc.status_code,
            content=_body(exc.code, exc.message, exc.details),
            headers=headers,
        )

    @app.exception_handler(APIError)
    async def _postgrest_error(request: Request, exc: APIError) -> JSONResponse:
        return await _app_error(request, translate_postgrest_error(exc))

    @app.exception_handler(RequestValidationError)
    async def _validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        # Report where and why, never the submitted values (they may be personal data).
        details = [
            {"field": ".".join(str(p) for p in e["loc"] if p != "body"), "message": e["msg"]}
            for e in exc.errors()
        ]
        return JSONResponse(
            status_code=422,
            content=_body("validation_error", "Some fields are invalid.", details),
        )

    @app.exception_handler(StarletteHTTPException)
    async def _http_error(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        codes = {404: "not_found", 405: "method_not_allowed"}
        return JSONResponse(
            status_code=exc.status_code,
            content=_body(codes.get(exc.status_code, "http_error"), str(exc.detail)),
        )

    @app.exception_handler(Exception)
    async def _unhandled(_: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled error", exc_info=exc)
        return JSONResponse(
            status_code=500,
            content=_body("internal_error", "Something went wrong on our side."),
        )
