"""PRIVILEGED Supabase access (service role). Backend only.

The service role key bypasses Row Level Security. Rules for this module:
  * It is the only place the key is read.
  * Import it only from services that have ALREADY checked the caller's role.
  * Keep the surface small: creating and removing auth users, and the few database
    writes that ordinary users must not be able to make (profiles, later predictions).
"""

from __future__ import annotations

import logging
from typing import Any
from uuid import UUID

import httpx
from postgrest import SyncPostgrestClient

from app.core.config import Settings
from app.core.errors import (
    AppError,
    ConflictError,
    NotFoundError,
    ServiceUnavailableError,
    UnprocessableError,
    UpstreamError,
)
from app.db.clients import looks_like_jwt

logger = logging.getLogger(__name__)

# Roughly 100 years. Supabase has no "disabled" flag for auth users, only a ban.
_BAN_FOREVER = "876000h"


class RateLimitedError(AppError):
    status_code = 429
    code = "email_rate_limited"


def _service_headers(settings: Settings) -> dict[str, str]:
    key = settings.supabase_service_role_key.get_secret_value()
    headers = {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "apikey": key,
    }
    if looks_like_jwt(key):
        headers["Authorization"] = f"Bearer {key}"
    return headers


def create_service_client(settings: Settings, http: httpx.Client) -> SyncPostgrestClient:
    """Database client that bypasses RLS. Use sparingly."""
    return SyncPostgrestClient(settings.rest_url, headers=_service_headers(settings), http_client=http)


class SupabaseAuthAdmin:
    """Thin client for the Supabase Auth (GoTrue) admin REST API."""

    def __init__(self, settings: Settings, http: httpx.Client) -> None:
        self._base = settings.auth_url
        self._headers = _service_headers(settings)
        self._http = http

    def _request(
        self,
        method: str,
        path: str,
        *,
        json: dict[str, Any] | None = None,
        params: dict[str, str] | None = None,
    ) -> dict[str, Any]:
        try:
            response = self._http.request(
                method, f"{self._base}{path}", json=json, params=params, headers=self._headers
            )
        except httpx.HTTPError as exc:
            logger.error("Supabase Auth unreachable: %s", type(exc).__name__)
            raise ServiceUnavailableError(
                "The sign-in service is unreachable. Please try again."
            ) from None

        if response.is_success:
            return response.json() if response.content else {}
        raise self._translate(response)

    @staticmethod
    def _translate(response: httpx.Response) -> AppError:
        try:
            body = response.json()
        except ValueError:
            body = {}
        error_code = str(body.get("error_code") or body.get("code") or "")
        status = response.status_code
        logger.warning("Supabase Auth error status=%s error_code=%s", status, error_code)

        if error_code in {"email_exists", "user_already_exists"}:
            return ConflictError("An account with this email address already exists.")
        if error_code in {"over_email_send_rate_limit", "over_request_rate_limit"} or status == 429:
            return RateLimitedError(
                "Too many emails were sent recently. Wait a while, or use a temporary password instead."
            )
        if error_code == "email_address_not_authorized":
            return UnprocessableError(
                "Email delivery is not set up for this address. Configure custom SMTP in Supabase, "
                "or use a temporary password instead.",
                code="email_not_authorized",
            )
        if error_code == "weak_password":
            return UnprocessableError("The password is too weak.")
        if error_code == "user_not_found" or status == 404:
            return NotFoundError("User not found.")
        return UpstreamError("The sign-in service rejected the request.")

    def create_user(self, email: str, password: str, *, full_name: str) -> UUID:
        data = self._request(
            "POST",
            "/admin/users",
            json={
                "email": email,
                "password": password,
                "email_confirm": True,
                "user_metadata": {"full_name": full_name},
            },
        )
        return UUID(data["id"])

    def invite_user(self, email: str, *, full_name: str, redirect_to: str) -> UUID:
        data = self._request(
            "POST",
            "/invite",
            json={"email": email, "data": {"full_name": full_name}},
            params={"redirect_to": redirect_to},
        )
        return UUID(data["id"])

    def delete_user(self, user_id: UUID) -> None:
        self._request("DELETE", f"/admin/users/{user_id}")

    def set_banned(self, user_id: UUID, *, banned: bool) -> None:
        """Banned users cannot sign in or refresh tokens."""
        self._request(
            "PUT",
            f"/admin/users/{user_id}",
            json={"ban_duration": _BAN_FOREVER if banned else "none"},
        )

    def set_password(self, user_id: UUID, password: str) -> None:
        self._request("PUT", f"/admin/users/{user_id}", json={"password": password})

    def send_password_reset(self, email: str, *, redirect_to: str) -> None:
        self._request(
            "POST", "/recover", json={"email": email}, params={"redirect_to": redirect_to}
        )
