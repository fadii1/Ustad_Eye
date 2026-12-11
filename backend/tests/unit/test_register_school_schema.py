"""Public sign-up input: unknown keys are rejected, not silently dropped."""

import pytest
from pydantic import ValidationError

from app.schemas.auth import RegisterSchoolIn

VALID = {
    "school_name": "Hill School",
    "school_code": "HILL-1",
    "full_name": "Sara Ali",
    "email": "Sara@Example.com",
    "password": "a-long-enough-password",
}


def test_valid_body_lowercases_email():
    assert RegisterSchoolIn(**VALID).email == "sara@example.com"


@pytest.mark.parametrize("extra", [{"role": "admin"}, {"school_id": "x"}, {"is_demo": True}])
def test_extra_fields_are_rejected(extra):
    with pytest.raises(ValidationError):
        RegisterSchoolIn(**VALID, **extra)


@pytest.mark.parametrize("code", ["A", "has space", "x" * 31, "drop;table"])
def test_bad_school_codes_are_rejected(code):
    with pytest.raises(ValidationError):
        RegisterSchoolIn(**{**VALID, "school_code": code})


def test_short_password_is_rejected():
    with pytest.raises(ValidationError):
        RegisterSchoolIn(**{**VALID, "password": "short"})
