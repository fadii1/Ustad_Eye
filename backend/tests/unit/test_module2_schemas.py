"""Validation rules for the Module 2 request schemas."""

from __future__ import annotations

import uuid
from datetime import date, timedelta

import pytest
from pydantic import ValidationError

from app.schemas.classes import ClassCreate, ClassUpdate, TeacherAssignment, class_label, parse_embedded_count
from app.schemas.students import StudentCreate, StudentStatusChange, StudentUpdate

STUDENT = {
    "full_name": "Ali Hassan",
    "gender": "male",
    "guardian_name": "Hassan Raza",
    "guardian_phone": "+92 300 1234567",
}


class TestClassSchemas:
    def test_create_normalises(self):
        c = ClassCreate(name="  Grade 8  ", section="  ", academic_year="2026-27")
        assert (c.name, c.section, c.academic_year) == ("Grade 8", None, "2026-27")

    @pytest.mark.parametrize(
        "bad",
        [
            {},
            {"name": "", "academic_year": "2026"},
            {"name": "Grade", "academic_year": "next"},
            {"name": "x" * 81, "academic_year": "2026"},
            {"name": "Grade", "section": "x" * 21, "academic_year": "2026"},
        ],
    )
    def test_create_rejects(self, bad):
        with pytest.raises(ValidationError):
            ClassCreate(**bad)

    def test_update_needs_fields_and_can_clear_section(self):
        with pytest.raises(ValidationError):
            ClassUpdate()
        assert ClassUpdate(section=None).model_dump(exclude_unset=True) == {"section": None}
        with pytest.raises(ValidationError):
            ClassUpdate(name=None)
        with pytest.raises(ValidationError):
            ClassUpdate(academic_year=None)

    def test_teacher_assignment_deduplicates_later_and_caps_size(self):
        ids = [uuid.uuid4() for _ in range(3)]
        assert TeacherAssignment(teacher_ids=ids).teacher_ids == ids
        with pytest.raises(ValidationError):
            TeacherAssignment(teacher_ids=[uuid.uuid4() for _ in range(51)])

    def test_label_and_count_parsing(self):
        assert class_label("Grade 8", "A") == "Grade 8 / A"
        assert class_label("Grade 8", None) == "Grade 8"
        assert parse_embedded_count([{"count": 4}]) == 4
        assert parse_embedded_count([{"count": "0"}]) == 0
        assert parse_embedded_count([]) == 0
        assert parse_embedded_count(None) == 0


class TestStudentSchemas:
    def test_create_normalises(self):
        student = StudentCreate(**STUDENT, guardian_email="HASSAN@Example.COM", roll_number="  ")
        assert student.guardian_email == "hassan@example.com"
        assert student.roll_number is None

    @pytest.mark.parametrize(
        "override",
        [
            {"full_name": " "},
            {"gender": "unknown"},
            {"guardian_name": " "},
            {"guardian_phone": "phone"},
            {"guardian_email": "not-an-email"},
            {"roll_number": "x" * 31},
            {"date_of_birth": date.today() - timedelta(days=365)},
            {"date_of_birth": date(1900, 1, 1)},
            {"enrollment_date": date.today() + timedelta(days=1)},
            {"class_id": "not-a-uuid"},
        ],
    )
    def test_create_rejects_bad_values(self, override):
        with pytest.raises(ValidationError):
            StudentCreate(**{**STUDENT, **override})

    def test_update_requires_fields_and_keeps_nullable_ones(self):
        with pytest.raises(ValidationError):
            StudentUpdate()
        assert StudentUpdate(guardian_email=None).model_dump(exclude_unset=True) == {"guardian_email": None}
        with pytest.raises(ValidationError):
            StudentUpdate(full_name=None)
        with pytest.raises(ValidationError):
            StudentUpdate(gender=None)
        with pytest.raises(ValidationError):
            StudentUpdate(enrollment_date=None)
        with pytest.raises(ValidationError):
            StudentUpdate(date_of_birth=date.today())

    def test_status_change(self):
        assert StudentStatusChange(status="active").status == "active"
        assert StudentStatusChange(status="dropped_out", status_changed_on=date.today()).status == "dropped_out"
        with pytest.raises(ValidationError):
            StudentStatusChange(status="expelled")
        with pytest.raises(ValidationError):
            StudentStatusChange(status="active", status_changed_on=date.today() + timedelta(days=1))

    def test_leap_day_does_not_crash_validation(self):
        # date.today() may be February 29th; helper must not raise ValueError from .replace().
        from app.schemas.students import _check_dob

        _check_dob(date(2010, 2, 28))
