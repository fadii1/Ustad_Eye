"""JWT verification: the gatekeeper for every request, so it gets the most scrutiny."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
import uuid
from types import SimpleNamespace

import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from jwt.exceptions import PyJWKClientConnectionError, PyJWKClientError

from app.core.config import Settings
from app.core.errors import ServiceUnavailableError, UnauthorizedError
from app.core.security import TokenVerifier
from tests.helpers import TEST_ISSUER, TEST_JWT_SECRET, TEST_SUPABASE_URL, make_jwt


def make_settings(*, jwt_secret: str | None = TEST_JWT_SECRET) -> Settings:
    return Settings(
        _env_file=None,
        environment="test",
        supabase_url=TEST_SUPABASE_URL,
        supabase_anon_key="anon",
        supabase_service_role_key="service",
        supabase_jwt_secret=jwt_secret,
    )


class FakeJWKS:
    def __init__(self, key=None, error: Exception | None = None):
        self._key, self._error = key, error

    def get_signing_key_from_jwt(self, token):
        if self._error:
            raise self._error
        return SimpleNamespace(key=self._key)


@pytest.fixture
def user_id() -> uuid.UUID:
    return uuid.uuid4()


@pytest.fixture
def verifier() -> TokenVerifier:
    return TokenVerifier(make_settings())


def b64(data: bytes) -> bytes:
    return base64.urlsafe_b64encode(data).rstrip(b"=")


class TestSharedSecretTokens:
    def test_valid_token_returns_claims(self, verifier, user_id):
        claims = verifier.verify(make_jwt(user_id, email="t@example.com"))
        assert claims.user_id == user_id
        assert claims.email == "t@example.com"

    def test_expired_token_is_rejected_with_a_helpful_message(self, verifier, user_id):
        with pytest.raises(UnauthorizedError, match="expired"):
            verifier.verify(make_jwt(user_id, expires_in=-120))

    def test_small_clock_skew_is_tolerated(self, verifier, user_id):
        assert verifier.verify(make_jwt(user_id, expires_in=-3)).user_id == user_id

    def test_wrong_signature_is_rejected(self, verifier, user_id):
        with pytest.raises(UnauthorizedError):
            verifier.verify(make_jwt(user_id, secret="another-secret-" + "x" * 50))

    def test_wrong_audience_is_rejected(self, verifier, user_id):
        with pytest.raises(UnauthorizedError):
            verifier.verify(make_jwt(user_id, audience="somebody-else"))

    def test_wrong_issuer_is_rejected(self, verifier, user_id):
        with pytest.raises(UnauthorizedError):
            verifier.verify(make_jwt(user_id, issuer="https://evil.example/auth/v1"))

    @pytest.mark.parametrize("missing", ["aud", "iss", "exp", "sub"])
    def test_required_claims_must_be_present(self, verifier, user_id, missing):
        now = int(time.time())
        claims = {"sub": str(user_id), "aud": "authenticated", "iss": TEST_ISSUER,
                  "exp": now + 600, "role": "authenticated"}
        del claims[missing]
        token = jwt.encode(claims, TEST_JWT_SECRET, algorithm="HS256")
        with pytest.raises(UnauthorizedError):
            verifier.verify(token)

    def test_anon_style_token_without_a_user_is_rejected(self, verifier):
        with pytest.raises(UnauthorizedError):
            verifier.verify(make_jwt(None, role="anon"))

    def test_service_role_token_is_rejected_as_a_user_token(self, verifier):
        with pytest.raises(UnauthorizedError):
            verifier.verify(make_jwt(None, role="service_role"))

    def test_token_with_non_authenticated_role_is_rejected(self, verifier, user_id):
        with pytest.raises(UnauthorizedError):
            verifier.verify(make_jwt(user_id, role="service_role"))

    def test_non_uuid_subject_is_rejected(self, verifier):
        with pytest.raises(UnauthorizedError):
            verifier.verify(make_jwt("not-a-uuid"))

    @pytest.mark.parametrize("garbage", ["", "abc", "a.b.c", "Bearer x", "ey.ey.ey"])
    def test_garbage_is_rejected(self, verifier, garbage):
        with pytest.raises(UnauthorizedError):
            verifier.verify(garbage)

    def test_unsigned_alg_none_token_is_rejected(self, verifier, user_id):
        now = int(time.time())
        token = jwt.encode(
            {"sub": str(user_id), "aud": "authenticated", "iss": TEST_ISSUER, "exp": now + 600,
             "role": "authenticated"},
            key=None, algorithm="none",
        )
        with pytest.raises(UnauthorizedError):
            verifier.verify(token)

    def test_other_hmac_algorithms_are_not_accepted(self, verifier, user_id):
        # A 64+ byte secret keeps PyJWT's key-length warning out of the test output.
        long_secret = TEST_JWT_SECRET + "x" * 16
        with pytest.raises(UnauthorizedError):
            verifier.verify(make_jwt(user_id, algorithm="HS512", secret=long_secret))

    def test_hs256_tokens_are_rejected_when_no_secret_is_configured(self, user_id):
        with pytest.raises(UnauthorizedError):
            TokenVerifier(make_settings(jwt_secret=None)).verify(make_jwt(user_id))


class TestAsymmetricTokens:
    @pytest.fixture
    def keypair(self):
        private = ec.generate_private_key(ec.SECP256R1())
        private_pem = private.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption(),
        )
        public_pem = private.public_key().public_bytes(
            serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
        )
        return private_pem, public_pem, private.public_key()

    def _token(self, user_id, private_pem, **overrides):
        claims = {"sub": str(user_id), "aud": "authenticated", "iss": TEST_ISSUER,
                  "exp": int(time.time()) + 600, "role": "authenticated", **overrides}
        return jwt.encode(claims, private_pem, algorithm="ES256", headers={"kid": "key-1"})

    def test_valid_es256_token(self, keypair, user_id):
        private_pem, _, public_key = keypair
        verifier = TokenVerifier(make_settings(jwt_secret=None), jwks_client=FakeJWKS(public_key))
        assert verifier.verify(self._token(user_id, private_pem)).user_id == user_id

    def test_token_signed_by_a_different_key_is_rejected(self, keypair, user_id):
        _, _, public_key = keypair
        other_private = ec.generate_private_key(ec.SECP256R1()).private_bytes(
            serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
        )
        verifier = TokenVerifier(make_settings(jwt_secret=None), jwks_client=FakeJWKS(public_key))
        with pytest.raises(UnauthorizedError):
            verifier.verify(self._token(user_id, other_private))

    def test_algorithm_confusion_attack_is_rejected(self, keypair, user_id):
        """Attacker signs an HS256 token using the (public) PEM key as the HMAC secret."""
        _, public_pem, public_key = keypair
        header = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
        payload = b64(json.dumps({
            "sub": str(user_id), "aud": "authenticated", "iss": TEST_ISSUER,
            "exp": int(time.time()) + 600, "role": "authenticated",
        }).encode())
        signing_input = header + b"." + payload
        signature = b64(hmac.new(public_pem, signing_input, hashlib.sha256).digest())
        forged = (signing_input + b"." + signature).decode()

        # Even if the legacy secret IS configured, the public key must never act as an HMAC key.
        for settings in (make_settings(jwt_secret=None), make_settings()):
            with pytest.raises(UnauthorizedError):
                TokenVerifier(settings, jwks_client=FakeJWKS(public_key)).verify(forged)

    def test_unknown_key_id_is_unauthorized(self, keypair, user_id):
        private_pem, _, _ = keypair
        verifier = TokenVerifier(
            make_settings(jwt_secret=None), jwks_client=FakeJWKS(error=PyJWKClientError("no key"))
        )
        with pytest.raises(UnauthorizedError):
            verifier.verify(self._token(user_id, private_pem))

    def test_unreachable_jwks_endpoint_is_a_503_not_a_401(self, keypair, user_id):
        private_pem, _, _ = keypair
        verifier = TokenVerifier(
            make_settings(jwt_secret=None),
            jwks_client=FakeJWKS(error=PyJWKClientConnectionError("down")),
        )
        with pytest.raises(ServiceUnavailableError):
            verifier.verify(self._token(user_id, private_pem))
