"""Authentication and authorization across the real stack."""

from __future__ import annotations

import uuid

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from tests.helpers import create_user, make_jwt, service_role_key
from tests.integration.conftest import bearer


class TestHealthAndPlatform:
    def test_health_needs_no_login(self, client):
        response = client.get("/health")
        assert response.status_code == 200
        assert response.json() == {"status": "ok"}

    def test_responses_carry_privacy_and_tracing_headers(self, client):
        response = client.get("/health", headers={"X-Request-ID": "trace-123"})
        assert response.headers["x-request-id"] == "trace-123"
        assert response.headers["cache-control"] == "no-store"
        assert response.headers["x-content-type-options"] == "nosniff"

    def test_swagger_is_available_and_documents_bearer_auth(self, client):
        assert client.get("/docs").status_code == 200
        spec = client.get("/openapi.json").json()
        assert "/api/v1/auth/me" in spec["paths"]
        assert "/api/v1/teachers" in spec["paths"]
        assert any(s.get("scheme") == "bearer" for s in spec["components"]["securitySchemes"].values())

    def test_docs_can_be_switched_off(self, settings: Settings):
        off = settings.model_copy(update={"enable_docs": False})
        with TestClient(create_app(off)) as c:
            assert c.get("/docs").status_code == 404
            assert c.get("/openapi.json").status_code == 404

    def test_cors_allows_only_configured_origins(self, client):
        ok = client.options(
            "/api/v1/auth/me",
            headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET",
                     "Access-Control-Request-Headers": "authorization"},
        )
        assert ok.headers.get("access-control-allow-origin") == "http://localhost:5173"
        bad = client.options(
            "/api/v1/auth/me",
            headers={"Origin": "http://evil.example", "Access-Control-Request-Method": "GET"},
        )
        assert "access-control-allow-origin" not in bad.headers


class TestWhoAmI:
    def test_missing_token_is_401_in_the_standard_shape(self, client):
        response = client.get("/api/v1/auth/me")
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "unauthorized"
        assert response.headers["www-authenticate"] == "Bearer"

    def test_non_bearer_scheme_is_rejected(self, client):
        assert client.get("/api/v1/auth/me", headers={"Authorization": "Basic abc"}).status_code == 401

    def test_garbage_token_is_401(self, client):
        assert client.get("/api/v1/auth/me", headers={"Authorization": "Bearer not.a.jwt"}).status_code == 401

    def test_expired_token_is_401(self, client, world):
        response = client.get("/api/v1/auth/me", headers=bearer(world.admin_a, expires_in=-600))
        assert response.status_code == 401
        assert "expired" in response.json()["error"]["message"]

    def test_token_signed_with_the_wrong_secret_is_401(self, client, world):
        response = client.get(
            "/api/v1/auth/me", headers=bearer(world.admin_a, secret="x" * 64)
        )
        assert response.status_code == 401

    def test_the_service_role_key_cannot_be_used_as_a_user_token(self, client):
        response = client.get(
            "/api/v1/auth/me", headers={"Authorization": f"Bearer {service_role_key()}"}
        )
        assert response.status_code == 401

    def test_admin_profile(self, client, world):
        response = client.get("/api/v1/auth/me", headers=bearer(world.admin_a))
        assert response.status_code == 200
        body = response.json()
        assert body["id"] == str(world.admin_a)
        assert body["role"] == "admin"
        assert body["email"] == "admin.a@example.com"
        assert body["full_name"] == "Admin Alpha"
        assert body["school"] == {"id": str(world.school_a), "name": "School A", "is_demo": False}
        assert body["must_change_password"] is False

    def test_teacher_profile_and_demo_flag(self, client, world):
        response = client.get("/api/v1/auth/me", headers=bearer(world.teacher_b))
        body = response.json()
        assert body["role"] == "teacher"
        assert body["school"]["is_demo"] is True

    def test_authenticated_user_without_a_profile_is_403(self, client, db):
        stray = db.execute("insert into auth.users (email) values ('stray@example.com') returning id").fetchone()["id"]
        response = client.get("/api/v1/auth/me", headers=bearer(stray))
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "no_profile"

    def test_unknown_user_id_is_403_not_a_crash(self, client, world):
        response = client.get("/api/v1/auth/me", headers=bearer(uuid.uuid4()))
        assert response.status_code == 403

    def test_deactivated_account_is_403_even_with_a_valid_token(self, client, world):
        response = client.get("/api/v1/auth/me", headers=bearer(world.teacher_3))
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "account_disabled"

    def test_deactivation_takes_effect_immediately(self, client, db, world):
        headers = bearer(world.teacher_1)
        assert client.get("/api/v1/auth/me", headers=headers).status_code == 200
        db.execute("update public.profiles set is_active = false where id = %s", [world.teacher_1])
        assert client.get("/api/v1/auth/me", headers=headers).status_code == 403

    def test_role_comes_from_the_database_not_the_token(self, client, world):
        """Claims a user can influence (user_metadata, custom claims) must not grant a role."""
        headers = bearer(
            world.teacher_1,
            extra={"user_metadata": {"role": "admin"}, "app_metadata": {"role": "admin"}, "user_role": "admin"},
        )
        assert client.get("/api/v1/auth/me", headers=headers).json()["role"] == "teacher"
        assert client.get("/api/v1/teachers", headers=headers).status_code == 403

    def test_alternating_users_never_see_each_others_data(self, client, world):
        """All requests share one HTTP connection pool. Headers must be per request."""
        for _ in range(8):
            admin = client.get("/api/v1/auth/me", headers=bearer(world.admin_a)).json()
            teacher = client.get("/api/v1/auth/me", headers=bearer(world.teacher_1)).json()
            other_school = client.get("/api/v1/auth/me", headers=bearer(world.admin_b)).json()
            assert (admin["role"], teacher["role"]) == ("admin", "teacher")
            assert admin["school"]["id"] == str(world.school_a) == teacher["school"]["id"]
            assert other_school["school"]["id"] == str(world.school_b)

    def test_responses_never_contain_tokens_or_secrets(self, client, world):
        token = make_jwt(world.admin_a)
        response = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
        assert token not in response.text


class TestPasswordChangedFlag:
    def test_flag_is_reported_and_can_be_cleared(self, client, db, world):
        flagged = create_user(db, world.school_a, must_change_password=True, email="new.teacher@example.com")
        headers = bearer(flagged)
        assert client.get("/api/v1/auth/me", headers=headers).json()["must_change_password"] is True

        response = client.post("/api/v1/auth/me/password-changed", headers=headers)
        assert response.status_code == 204
        assert client.get("/api/v1/auth/me", headers=headers).json()["must_change_password"] is False

    def test_only_the_callers_own_flag_is_cleared(self, client, db, world):
        db.execute("update public.profiles set must_change_password = true where id in (%s, %s)",
                   [world.teacher_1, world.teacher_2])
        client.post("/api/v1/auth/me/password-changed", headers=bearer(world.teacher_1))
        flags = {
            r["id"]: r["must_change_password"]
            for r in db.execute("select id, must_change_password from public.profiles").fetchall()
        }
        assert flags[world.teacher_1] is False
        assert flags[world.teacher_2] is True

    def test_requires_login(self, client):
        assert client.post("/api/v1/auth/me/password-changed").status_code == 401


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("get", "/api/v1/teachers", None),
        ("post", "/api/v1/teachers", {"email": "x@example.com", "full_name": "Some Body"}),
        ("get", f"/api/v1/teachers/{uuid.uuid4()}", None),
        ("patch", f"/api/v1/teachers/{uuid.uuid4()}", {"full_name": "Some Body"}),
        ("post", f"/api/v1/teachers/{uuid.uuid4()}/password-reset", {"mode": "email"}),
    ],
)
class TestTeacherEndpointsRequireAnAdministrator:
    def test_anonymous_gets_401(self, client, method, path, body):
        assert getattr(client, method)(path, **({"json": body} if body else {})).status_code == 401

    def test_teacher_gets_403(self, client, world, method, path, body):
        response = getattr(client, method)(
            path, headers=bearer(world.teacher_1), **({"json": body} if body else {})
        )
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "insufficient_role"

