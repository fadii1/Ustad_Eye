"""Verification of Supabase access tokens (JWTs).

Supabase projects sign tokens one of two ways:
  * asymmetric keys (ES256 / RS256). We verify with the public keys from the JWKS endpoint.
  * the legacy shared secret (HS256). We verify with SUPABASE_JWT_SECRET.

The algorithm is chosen from the token header, but only from a fixed allow-list, and
each algorithm is bound to its own kind of key. A token that claims HS256 can therefore
never be verified with a public key (the classic "algorithm confusion" attack), and
"none" is never accepted.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any, Protocol
from uuid import UUID

import jwt
from jwt import PyJWKClient
from jwt.exceptions import PyJWKClientConnectionError, PyJWKClientError

from app.core.config import Settings
from app.core.errors import ServiceUnavailableError, UnauthorizedError

logger = logging.getLogger(__name__)

ASYMMETRIC_ALGORITHMS = frozenset({"ES256", "RS256"})
SYMMETRIC_ALGORITHMS = frozenset({"HS256"})
INVALID_TOKEN = "Your session is not valid. Please sign in again."  # noqa: S105 (a message, not a secret)


class _SigningKey(Protocol):
    key: Any


class JWKSClient(Protocol):
    def get_signing_key_from_jwt(self, token: str) -> _SigningKey: ...


@dataclass(frozen=True)
class TokenClaims:
    user_id: UUID
    email: str | None
    raw: dict[str, Any]


class TokenVerifier:
    def __init__(self, settings: Settings, jwks_client: JWKSClient | None = None) -> None:
        self._settings = settings
        self._jwks_client = jwks_client

    def _jwks(self) -> JWKSClient:
        if self._jwks_client is None:
            # PyJWKClient caches keys, so the endpoint is not called on every request.
            self._jwks_client = PyJWKClient(
                self._settings.jwks_url,
                cache_keys=True,
                lifespan=600,
                timeout=5,
                headers={"apikey": self._settings.supabase_anon_key.get_secret_value()},
            )
        return self._jwks_client

    def verify(self, token: str) -> TokenClaims:
        try:
            algorithm = jwt.get_unverified_header(token).get("alg")
        except jwt.PyJWTError:
            raise UnauthorizedError(INVALID_TOKEN) from None

        key: Any
        if algorithm in SYMMETRIC_ALGORITHMS:
            secret = self._settings.supabase_jwt_secret
            if secret is None:
                logger.warning("HS256 token received but SUPABASE_JWT_SECRET is not configured")
                raise UnauthorizedError(INVALID_TOKEN)
            key = secret.get_secret_value()
        elif algorithm in ASYMMETRIC_ALGORITHMS:
            try:
                key = self._jwks().get_signing_key_from_jwt(token).key
            except PyJWKClientConnectionError:
                logger.error("Could not reach the Supabase JWKS endpoint")
                raise ServiceUnavailableError(
                    "Sign-in service is temporarily unreachable. Please try again."
                ) from None
            except (PyJWKClientError, jwt.PyJWTError):
                raise UnauthorizedError(INVALID_TOKEN) from None
        else:
            raise UnauthorizedError(INVALID_TOKEN)

        try:
            claims = jwt.decode(
                token,
                key,
                algorithms=[algorithm],
                audience=self._settings.supabase_jwt_audience,
                issuer=self._settings.jwt_issuer,
                leeway=10,
                options={"require": ["exp", "sub", "aud", "iss"]},
            )
        except jwt.ExpiredSignatureError:
            raise UnauthorizedError("Your session has expired. Please sign in again.") from None
        except jwt.PyJWTError:
            raise UnauthorizedError(INVALID_TOKEN) from None

        try:
            user_id = UUID(str(claims["sub"]))
        except ValueError:
            raise UnauthorizedError(INVALID_TOKEN) from None

        # Supabase's anon and service keys are also JWTs. They have no user (sub) so they
        # already failed above, and we refuse anything not issued to a signed-in user.
        if claims.get("role") != "authenticated":
            raise UnauthorizedError(INVALID_TOKEN)

        return TokenClaims(user_id=user_id, email=claims.get("email"), raw=claims)
