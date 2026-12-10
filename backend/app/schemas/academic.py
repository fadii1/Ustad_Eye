from __future__ import annotations

from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.common import Page

AttendanceStatus = Literal["present", "absent", "late", "excused"]
AssessmentType = Literal["quiz", "test"]
FeeStatus = Literal["paid", "pending", "overdue"]

MIN_RECORD_DATE = date(2000, 1, 1)


def _blank_to_none(value: object) -> object:
    if isinstance(value, str):
        return value.strip() or None
    return value


def validate_record_date(value: date, *, label: str) -> date:
    if value > date.today():
        raise ValueError(f"{label} cannot be in the future.")
    if value < MIN_RECORD_DATE:
        raise ValueError(f"{label} is too far in the past.")
    return value


class DateRange:
    """Optional ?from=YYYY-MM-DD&to=YYYY-MM-DD query parameters."""

    def __init__(self, from_: date | None = None, to: date | None = None) -> None:
        self.from_ = from_
        self.to = to
        if from_ and to and from_ > to:
            raise ValueError("The 'from' date must be on or before the 'to' date.")


# --------------------------------------------------------------------------- attendance
class AttendanceEntry(BaseModel):
    model_config = ConfigDict(extra="forbid")

    student_id: UUID
    status: AttendanceStatus
    remarks: Annotated[str | None, Field(max_length=500)] = None

    _clean = field_validator("remarks", mode="before")(_blank_to_none)


class AttendanceBulk(BaseModel):
    model_config = ConfigDict(extra="forbid")

    class_id: UUID
    attendance_date: date
    entries: list[AttendanceEntry] = Field(min_length=1, max_length=500)

    @field_validator("attendance_date")
    @classmethod
    def _date_valid(cls, value: date) -> date:
        return validate_record_date(value, label="Attendance date")

    @model_validator(mode="after")
    def _no_duplicate_students(self) -> AttendanceBulk:
        ids = [entry.student_id for entry in self.entries]
        if len(ids) != len(set(ids)):
            raise ValueError("Each student may appear only once per day.")
        return self


class AttendanceUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: AttendanceStatus | None = None
    remarks: Annotated[str | None, Field(max_length=500)] = None

    _clean = field_validator("remarks", mode="before")(_blank_to_none)

    @model_validator(mode="after")
    def _at_least_one(self) -> AttendanceUpdate:
        if not self.model_fields_set:
            raise ValueError("Provide a status or remarks to update.")
        if "status" in self.model_fields_set and self.status is None:
            raise ValueError("Attendance status cannot be empty.")
        return self


class AttendanceRollItem(BaseModel):
    student_id: UUID
    full_name: str
    roll_number: str | None
    status: AttendanceStatus | None
    remarks: str | None
    record_id: UUID | None


class AttendanceSummary(BaseModel):
    present: int
    absent: int
    late: int
    excused: int
    recorded: int
    total: int
    percentage: float | None = Field(
        description="late counts as present, excused days are excluded. Null when no day was counted."
    )


class AttendanceRoll(BaseModel):
    class_id: UUID
    class_label: str
    attendance_date: date
    items: list[AttendanceRollItem]
    summary: AttendanceSummary


class AttendanceRecordOut(BaseModel):
    id: UUID
    student_id: UUID
    attendance_date: date
    status: AttendanceStatus
    remarks: str | None
    recorded_by: UUID | None
    created_at: datetime | None = None
    updated_at: datetime | None = None


class AttendanceHistory(BaseModel):
    student_id: UUID
    from_date: date | None
    to_date: date | None
    summary: AttendanceSummary
    items: list[AttendanceRecordOut]


class BulkResult(BaseModel):
    saved: int
    skipped: int = 0


# --------------------------------------------------------------------------- academic scores
class AcademicCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    student_id: UUID
    subject: Annotated[str, Field(min_length=1, max_length=80, examples=["Math"])]
    assessment_type: AssessmentType
    title: Annotated[str, Field(min_length=1, max_length=120, examples=["Unit test 1"])]
    score: Annotated[float, Field(ge=0)]
    max_score: Annotated[float, Field(gt=0)]
    assessed_on: date

    _clean = field_validator("subject", "title", mode="before")(_blank_to_none)

    @model_validator(mode="after")
    def _check(self) -> AcademicCreate:
        if self.score > self.max_score:
            raise ValueError("The score cannot be more than the maximum score.")
        validate_record_date(self.assessed_on, label="Assessment date")
        return self


class AcademicBulk(BaseModel):
    model_config = ConfigDict(extra="forbid")

    records: list[AcademicCreate] = Field(min_length=1, max_length=500)


class AcademicUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    subject: Annotated[str | None, Field(min_length=1, max_length=80)] = None
    assessment_type: AssessmentType | None = None
    title: Annotated[str | None, Field(min_length=1, max_length=120)] = None
    score: Annotated[float | None, Field(ge=0)] = None
    max_score: Annotated[float | None, Field(gt=0)] = None
    assessed_on: date | None = None

    _clean = field_validator("subject", "title", mode="before")(_blank_to_none)

    @model_validator(mode="after")
    def _check(self) -> AcademicUpdate:
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        for required in ("subject", "assessment_type", "title", "score", "max_score", "assessed_on"):
            if required in self.model_fields_set and getattr(self, required) is None:
                raise ValueError(f"{required.replace('_', ' ')} cannot be empty.")
        if self.assessed_on:
            validate_record_date(self.assessed_on, label="Assessment date")
        if self.score is not None and self.max_score is not None and self.score > self.max_score:
            raise ValueError("The score cannot be more than the maximum score.")
        return self


class AcademicRecordOut(BaseModel):
    id: UUID
    student_id: UUID
    student_name: str | None = None
    class_label: str | None = None
    subject: str
    assessment_type: AssessmentType
    title: str
    score: float
    max_score: float
    percentage: float
    assessed_on: date
    recorded_by: UUID | None
    created_at: datetime | None = None
    updated_at: datetime | None = None


class AcademicPage(Page[AcademicRecordOut]):
    pass


class AcademicSummary(BaseModel):
    record_count: int
    average_percentage: float | None
    latest_assessed_on: date | None


class AcademicHistory(BaseModel):
    student_id: UUID
    summary: AcademicSummary
    items: list[AcademicRecordOut]


# --------------------------------------------------------------------------- fees
class FeeCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    student_id: UUID
    fee_month: date
    amount_due: Annotated[float, Field(ge=0)]
    amount_paid: Annotated[float, Field(ge=0)] = 0
    due_date: date

    @model_validator(mode="after")
    def _check(self) -> FeeCreate:
        if self.amount_paid > self.amount_due:
            raise ValueError("Amount paid cannot be more than the amount due.")
        if self.fee_month < MIN_RECORD_DATE:
            raise ValueError("Fee month is too far in the past.")
        return self


class FeeBulk(BaseModel):
    model_config = ConfigDict(extra="forbid")

    class_id: UUID
    fee_month: date
    amount_due: Annotated[float, Field(ge=0)]
    due_date: date


class FeeUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    amount_due: Annotated[float | None, Field(ge=0)] = None
    amount_paid: Annotated[float | None, Field(ge=0)] = None
    due_date: date | None = None
    paid_on: date | None = None
    status: FeeStatus | None = Field(
        default=None,
        description=(
            "Optional shortcut: paid = full amount, pending = unpaid and not overdue, "
            "overdue = unpaid and past due."
        ),
    )

    @model_validator(mode="after")
    def _check(self) -> FeeUpdate:
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        for required in ("amount_due", "amount_paid", "due_date"):
            if required in self.model_fields_set and getattr(self, required) is None:
                raise ValueError(f"{required.replace('_', ' ')} cannot be empty.")
        return self


class FeeOut(BaseModel):
    id: UUID
    student_id: UUID
    student_name: str | None = None
    class_label: str | None = None
    fee_month: date
    amount_due: float
    amount_paid: float
    balance: float
    due_date: date
    status: FeeStatus
    paid_on: date | None
    recorded_by: UUID | None
    created_at: datetime | None = None
    updated_at: datetime | None = None


class FeePage(Page[FeeOut]):
    pass


class FeeSummary(BaseModel):
    paid: int
    pending: int
    overdue: int
    total_due: float
    total_paid: float
    balance: float


class FeeHistory(BaseModel):
    student_id: UUID
    summary: FeeSummary
    items: list[FeeOut]
