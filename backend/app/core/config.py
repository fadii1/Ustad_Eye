"""Application settings, read from environment variables (or backend/.env)."""

from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    environment: Literal["development", "test", "production"] = "development"
    log_level: str = "INFO"
    enable_docs: bool = True

    # Browser origins allowed to call the API, comma separated.
    cors_origins: str = "http://localhost:5173"
    # Where invite and password-reset emails send people back to.
    frontend_url: str = "http://localhost:5173"
    # Public "register your school" sign-up. Off unless set; each sign-up creates a school and its admin.
    allow_school_signup: bool = False

    supabase_url: str
    supabase_anon_key: SecretStr
    # Bypasses Row Level Security. Backend only. Never log it, never send it to the browser.
    supabase_service_role_key: SecretStr
    # Only for projects still on the legacy HS256 "JWT secret".
    supabase_jwt_secret: SecretStr | None = None
    supabase_jwt_audience: str = "authenticated"
    supabase_jwt_issuer: str | None = None
    supabase_rest_url: str | None = None

    @model_validator(mode="after")
    def _normalise_and_check(self) -> Settings:
        self.supabase_url = self.supabase_url.rstrip("/")
        if self.supabase_jwt_secret is not None and not self.supabase_jwt_secret.get_secret_value():
            self.supabase_jwt_secret = None
        if not self.supabase_jwt_issuer:
            self.supabase_jwt_issuer = None
        if not self.supabase_rest_url:
            self.supabase_rest_url = None

        if self.environment == "production":
            if not self.supabase_url.startswith("https://"):
                raise ValueError("SUPABASE_URL must use https in production")
            if "*" in self.cors_origin_list:
                raise ValueError("CORS_ORIGINS must list explicit origins in production")
        return self

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]

    @property
    def rest_url(self) -> str:
        return self.supabase_rest_url or f"{self.supabase_url}/rest/v1"

    @property
    def auth_url(self) -> str:
        return f"{self.supabase_url}/auth/v1"

    @property
    def jwt_issuer(self) -> str:
        return self.supabase_jwt_issuer or self.auth_url

    @property
    def jwks_url(self) -> str:
        return f"{self.auth_url}/.well-known/jwks.json"


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]  # values come from the environment
