from __future__ import annotations

import json
import uuid

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from postgrest.exceptions import APIError
from pydantic import BaseModel

from app.core.config import Settings
from app.core.errors import (
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ServiceUnavailableError,
    UnprocessableError,
    UpstreamError,
    register_exception_handlers,
    translate_postgrest_error,
)
from app.db.admin_client import RateLimitedError, SupabaseAuthAdmin


class Payload(BaseModel):
    name: str
    age: int


def settings(service_key: str = "eyJ.legacy.service-key") -> Settings:
    return Settings(
        _env_file=None,
        supabase_url="https://abc.supabase.co",
        supabase_anon_key="anon-key",
        supabase_service_role_key=service_key,
    )


def admin_with(handler, service_key: str = "eyJ.legacy.service-key") -> tuple[SupabaseAuthAdmin, list]:
    seen: list[httpx.Request] = []

    def recording(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return handler(request)

    http = httpx.Client(transport=httpx.MockTransport(recording))
    return SupabaseAuthAdmin(settings(service_key), http), seen


class TestAuthAdminRequests:
    def test_create_user_confirms_email_and_returns_id(self):
        new_id = uuid.uuid4()
        admin, seen = admin_with(lambda r: httpx.Response(200, json={"id": str(new_id)}))
        assert admin.create_user("t@example.com", "Pw-1234-abcd", full_name="Teacher") == new_id
        request = seen[0]
        assert (request.method, str(request.url)) == ("POST", "https://abc.supabase.co/auth/v1/admin/users")
        body = json.loads(request.content)
        assert body["email_confirm"] is True
        assert body["password"] == "Pw-1234-abcd"
        assert request.headers["authorization"] == "Bearer eyJ.legacy.service-key"
        assert request.headers["apikey"] == "eyJ.legacy.service-key"

    def test_new_style_secret_keys_are_sent_as_apikey_only(self):
        admin, seen = admin_with(lambda r: httpx.Response(200, json={}), service_key="sb_secret_abc")
        admin.set_password(uuid.uuid4(), "Pw-1234-abcd")
        assert seen[0].headers["apikey"] == "sb_secret_abc"
        assert "authorization" not in seen[0].headers

    def test_invite_sends_redirect_target(self):
        new_id = uuid.uuid4()
        admin, seen = admin_with(lambda r: httpx.Response(200, json={"id": str(new_id)}))
        admin.invite_user("t@example.com", full_name="T", redirect_to="http://app.test/set-password")
        assert seen[0].url.path == "/auth/v1/invite"
        assert seen[0].url.params["redirect_to"] == "http://app.test/set-password"

    def test_ban_and_unban(self):
        admin, seen = admin_with(lambda r: httpx.Response(200, json={}))
        user_id = uuid.uuid4()
        admin.set_banned(user_id, banned=True)
        admin.set_banned(user_id, banned=False)
        assert json.loads(seen[0].content) == {"ban_duration": "876000h"}
        assert json.loads(seen[1].content) == {"ban_duration": "none"}
        assert seen[0].method == "PUT"

    def test_delete_accepts_empty_response(self):
        admin, _ = admin_with(lambda r: httpx.Response(200))
        admin.delete_user(uuid.uuid4())


class TestAuthAdminErrors:
    @pytest.mark.parametrize(
        ("status", "body", "expected"),
        [
            (422, {"error_code": "email_exists"}, ConflictError),
            (422, {"error_code": "weak_password"}, UnprocessableError),
            (429, {"error_code": "over_email_send_rate_limit"}, RateLimitedError),
            (429, {}, RateLimitedError),
            (400, {"error_code": "email_address_not_authorized"}, UnprocessableError),
            (404, {"error_code": "user_not_found"}, NotFoundError),
            (500, {"msg": "boom"}, UpstreamError),
        ],
    )
    def test_provider_errors_become_app_errors(self, status, body, expected):
        admin, _ = admin_with(lambda r: httpx.Response(status, json=body))
        with pytest.raises(expected):
            admin.create_user("t@example.com", "Pw-1234-abcd", full_name="Teacher")

    def test_non_json_error_body_is_handled(self):
        admin, _ = admin_with(lambda r: httpx.Response(502, text="<html>bad gateway</html>"))
        with pytest.raises(UpstreamError):
            admin.send_password_reset("t@example.com", redirect_to="http://app.test")

    def test_network_failure_is_reported_as_unavailable(self):
        def boom(request):
            raise httpx.ConnectError("no route")

        admin, _ = admin_with(boom)
        with pytest.raises(ServiceUnavailableError):
            admin.delete_user(uuid.uuid4())

    def test_rate_limit_message_points_to_the_alternative(self):
        admin, _ = admin_with(lambda r: httpx.Response(429, json={}))
        with pytest.raises(RateLimitedError) as info:
            admin.invite_user("t@example.com", full_name="T", redirect_to="http://app.test")
        assert "temporary password" in info.value.message


class TestPostgrestErrorTranslation:
    @pytest.mark.parametrize(
        ("code", "expected"),
        [
            ("42501", ForbiddenError),
            ("23505", ConflictError),
            ("23514", UnprocessableError),
            ("23503", UnprocessableError),
            ("PGRST301", Exception),
            ("XX000", UpstreamError),
        ],
    )
    def test_codes_map_to_safe_errors(self, code, expected):
        error = translate_postgrest_error(APIError({"code": code, "message": "secret internal detail"}))
        assert isinstance(error, expected)
        assert "secret internal detail" not in error.message


class TestHandlers:
    @pytest.fixture
    def client(self):
        app = FastAPI()
        register_exception_handlers(app)

        @app.post("/echo")
        def echo(payload: Payload):
            return payload

        @app.get("/forbidden")
        def forbidden():
            raise ForbiddenError("No.", code="nope")

        @app.get("/pg")
        def pg():
            raise APIError({"code": "23505", "message": "duplicate key value violates unique constraint"})

        @app.get("/boom")
        def boom():
            raise RuntimeError("database password is hunter2")

        return TestClient(app, raise_server_exceptions=False)

    def test_app_errors_use_the_standard_shape(self, client):
        response = client.get("/forbidden")
        assert response.status_code == 403
        assert response.json() == {"error": {"code": "nope", "message": "No.", "details": None}}

    def test_validation_errors_list_fields_but_not_values(self, client):
        response = client.post("/echo", json={"name": "Sensitive Child Name", "age": "old"})
        body = response.json()
        assert response.status_code == 422
        assert body["error"]["code"] == "validation_error"
        assert body["error"]["details"][0]["field"] == "age"
        assert "Sensitive Child Name" not in response.text

    def test_postgrest_errors_are_translated(self, client):
        response = client.get("/pg")
        assert response.status_code == 409
        assert "duplicate key" not in response.text

    def test_unknown_routes_use_the_standard_shape(self, client):
        response = client.get("/nope")
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "not_found"

    def test_unexpected_errors_do_not_leak_details(self, client):
        response = client.get("/boom")
        assert response.status_code == 500
        assert "hunter2" not in response.text
        assert response.json()["error"]["code"] == "internal_error"

    def test_401_adds_www_authenticate(self):
        from app.core.errors import UnauthorizedError

        app = FastAPI()
        register_exception_handlers(app)

        @app.get("/private")
        def private():
            raise UnauthorizedError("Sign in.")

        response = TestClient(app).get("/private")
        assert response.status_code == 401
        assert response.headers["www-authenticate"] == "Bearer"
