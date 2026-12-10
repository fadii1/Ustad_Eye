from __future__ import annotations

import re

import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.schemas.common import PageParams
from app.schemas.teachers import PasswordResetRequest, TeacherCreate, TeacherUpdate
from app.services.passwords import generate_temporary_password
from app.services.teachers import quote_filter_value


def settings(**overrides):
    base = {
        "_env_file": None,
        "supabase_url": "https://abc.supabase.co/",
        "supabase_anon_key": "anon",
        "supabase_service_role_key": "service",
    }
    return Settings(**{**base, **overrides})


class TestSettings:
    def test_urls_are_derived_from_the_project_url(self):
        s = settings()
        assert s.supabase_url == "https://abc.supabase.co"
        assert s.rest_url == "https://abc.supabase.co/rest/v1"
        assert s.auth_url == "https://abc.supabase.co/auth/v1"
        assert s.jwks_url == "https://abc.supabase.co/auth/v1/.well-known/jwks.json"
        assert s.jwt_issuer == "https://abc.supabase.co/auth/v1"

    def test_overrides_win(self):
        s = settings(supabase_rest_url="http://127.0.0.1:3000", supabase_jwt_issuer="https://x/auth/v1")
        assert s.rest_url == "http://127.0.0.1:3000"
        assert s.jwt_issuer == "https://x/auth/v1"

    def test_blank_optional_values_are_treated_as_unset(self):
        s = settings(supabase_jwt_secret="", supabase_jwt_issuer="", supabase_rest_url="")
        assert s.supabase_jwt_secret is None
        assert s.jwt_issuer == "https://abc.supabase.co/auth/v1"

    def test_cors_origins_are_split_and_trimmed(self):
        s = settings(cors_origins="http://a.test/, http://b.test ,")
        assert s.cors_origin_list == ["http://a.test", "http://b.test"]

    def test_secrets_are_not_shown_in_repr(self):
        shown = repr(settings(supabase_service_role_key="super-secret-value", supabase_jwt_secret="jwt-secret-value"))
        assert "super-secret-value" not in shown
        assert "jwt-secret-value" not in shown

    def test_production_requires_https_and_explicit_origins(self):
        with pytest.raises(ValidationError):
            settings(environment="production", supabase_url="http://abc.supabase.co")
        with pytest.raises(ValidationError):
            settings(environment="production", cors_origins="*")
        assert settings(environment="production", cors_origins="https://school.example")


class TestTeacherSchemas:
    def test_create_normalises_input(self):
        t = TeacherCreate(email="Sana.Malik@Example.com", full_name="  Sana Malik ", phone="  ")
        assert (t.email, t.full_name, t.phone) == ("sana.malik@example.com", "Sana Malik", None)
        assert t.onboarding == "temporary_password"

    @pytest.mark.parametrize(
        "bad",
        [
            {"email": "not-an-email", "full_name": "Sana"},
            {"email": "a@example.com", "full_name": "S"},
            {"email": "a@example.com", "full_name": "x" * 121},
            {"email": "a@example.com", "full_name": "Sana", "phone": "call me"},
            {"email": "a@example.com", "full_name": "Sana", "onboarding": "magic"},
            {"email": "a@example.com", "full_name": "Sana", "role": "admin"},
        ],
    )
    def test_create_rejects_bad_input(self, bad):
        with pytest.raises(ValidationError):
            TeacherCreate(**bad)

    def test_update_needs_at_least_one_field(self):
        with pytest.raises(ValidationError):
            TeacherUpdate()

    def test_update_only_reports_fields_that_were_sent(self):
        assert TeacherUpdate(full_name="New Name").model_dump(exclude_unset=True) == {
            "full_name": "New Name"
        }

    def test_update_can_clear_phone(self):
        assert TeacherUpdate(phone=None).model_dump(exclude_unset=True) == {"phone": None}
        assert TeacherUpdate(phone="").model_dump(exclude_unset=True) == {"phone": None}

    @pytest.mark.parametrize("bad", [{"full_name": None}, {"is_active": None}, {"role": "admin"}])
    def test_update_rejects_bad_input(self, bad):
        with pytest.raises(ValidationError):
            TeacherUpdate(**bad)

    def test_password_reset_modes(self):
        assert PasswordResetRequest().mode == "temporary_password"
        with pytest.raises(ValidationError):
            PasswordResetRequest(mode="sms")


class TestPaging:
    def test_range_is_inclusive_and_zero_based(self):
        p = PageParams(page=3, page_size=20)
        assert (p.start, p.end) == (40, 59)


class TestFilterQuoting:
    @pytest.mark.parametrize(
        ("raw", "quoted"),
        [
            ("*sana*", '"*sana*"'),
            ("a,b", '"a,b"'),
            ("x),role.eq.admin", '"x),role.eq.admin"'),
            ('say "hi"', '"say \\"hi\\""'),
            ("back\\slash", '"back\\\\slash"'),
        ],
    )
    def test_values_are_quoted_and_escaped(self, raw, quoted):
        assert quote_filter_value(raw) == quoted


class TestTemporaryPasswords:
    def test_format_and_character_classes(self):
        pattern = re.compile(r"^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$")
        for _ in range(300):
            pw = generate_temporary_password()
            assert pattern.match(pw), pw
            letters = pw.replace("-", "")
            assert any(c.isupper() for c in letters)
            assert any(c.islower() for c in letters)
            assert any(c.isdigit() for c in letters)

    def test_no_ambiguous_characters(self):
        for _ in range(300):
            assert not set(generate_temporary_password()) & set("0O1lI")

    def test_passwords_are_not_repeated(self):
        assert len({generate_temporary_password() for _ in range(500)}) == 500
