"""Data API client scoped to the signed-in user.

Queries made with this client carry the user's own JWT, so PostgreSQL applies
Row Level Security as that user. This is the DEFAULT way the backend reads and writes data.
The privileged alternative lives in app/db/admin_client.py.
"""

from __future__ import annotations

from functools import lru_cache

import httpx
from postgrest import SyncPostgrestClient

from app.core.config import Settings


@lru_cache
def get_http_client() -> httpx.Client:
    """One connection pool shared by every Supabase call. Closed on shutdown."""
    return httpx.Client(
        timeout=httpx.Timeout(10.0, connect=5.0),
        limits=httpx.Limits(max_connections=50, max_keepalive_connections=20),
    )


def close_http_client() -> None:
    if get_http_client.cache_info().currsize:
        get_http_client().close()
        get_http_client.cache_clear()


def looks_like_jwt(key: str) -> bool:
    """Legacy anon/service keys are JWTs. The newer sb_publishable_/sb_secret_ keys are not."""
    return key.startswith("eyJ")


def create_user_client(
    settings: Settings, http: httpx.Client, access_token: str
) -> SyncPostgrestClient:
    headers = {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "apikey": settings.supabase_anon_key.get_secret_value(),
        "Authorization": f"Bearer {access_token}",
    }
    return SyncPostgrestClient(settings.rest_url, headers=headers, http_client=http)
