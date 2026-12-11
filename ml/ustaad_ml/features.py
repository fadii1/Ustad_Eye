"""Feature calculation shared by training and serving.

Only rows dated on or before `as_of_date` are used. This is what prevents future
information from leaking into a historical training snapshot.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any, Iterable

from ustaad_ml.types import FeatureVector

Record = dict[str, Any]


# Attendance is compared over two back-to-back windows of this many days.
ATTENDANCE_WINDOW_DAYS = 15

def as_date(value: Any) -> date:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    return date.fromisoformat(str(value)[:10])


def _month_start(value: date) -> date:
    return value.replace(day=1)


def _previous_month(value: date) -> date:
    return (value.replace(day=1) - timedelta(days=1)).replace(day=1)


def _pct(numerator: float, denominator: float) -> float | None:
    if denominator <= 0:
        return None
    return round(100.0 * numerator / denominator, 1)


def attendance_percentage(present: int, late: int, absent: int) -> float | None:
    return _pct(present + late, present + late + absent)


def _window(rows: Iterable[Record], key: str, start: date, end: date) -> list[Record]:
    return [row for row in rows if start <= as_date(row[key]) <= end]


def _attendance_stats(rows: list[Record]) -> dict[str, int]:
    counts = {"present": 0, "late": 0, "absent": 0, "excused": 0}
    for row in rows:
        counts[row["status"]] += 1
    return counts


def _absence_streak(rows: list[Record]) -> int:
    """Consecutive absent records at the end of the attendance history."""
    ordered = sorted(rows, key=lambda row: as_date(row["attendance_date"]), reverse=True)
    streak = 0
    for row in ordered:
        if row["status"] != "absent":
            break
        streak += 1
    return streak


def _academic_percentages(rows: list[Record]) -> list[tuple[date, float]]:
    result = []
    for row in rows:
        maximum = float(row["max_score"])
        if maximum > 0:
            result.append((as_date(row["assessed_on"]), round(100.0 * float(row["score"]) / maximum, 1)))
    return result


def _trend_per_30_days(points: list[tuple[date, float]]) -> float | None:
    """Least-squares slope in percentage points per 30 days.

    Fewer than two distinct dates cannot establish a trend.
    """
    if len({day for day, _ in points}) < 2:
        return None
    origin = min(day for day, _ in points)
    xs = [(day - origin).days for day, _ in points]
    ys = [value for _, value in points]
    mean_x = sum(xs) / len(xs)
    mean_y = sum(ys) / len(ys)
    denominator = sum((x - mean_x) ** 2 for x in xs)
    if denominator == 0:
        return None
    slope = sum((x - mean_x) * (y - mean_y) for x, y in zip(xs, ys, strict=True)) / denominator
    return round(slope * 30, 1)


def _fee_as_of(row: Record, as_of: date) -> dict[str, Any]:
    due = float(row["amount_due"])
    paid = float(row["amount_paid"])
    return {
        "month": _month_start(as_date(row["fee_month"])),
        "balance": max(0.0, due - paid),
        "due": due,
        "unpaid": paid < due,
        "overdue": paid < due and as_date(row["due_date"]) < as_of,
    }


def _consecutive_unpaid(fees: list[dict[str, Any]]) -> int:
    if not fees:
        return 0
    by_month = {fee["month"]: fee for fee in fees}
    latest = max(by_month)
    count = 0
    month = latest
    while month in by_month and by_month[month]["unpaid"]:
        count += 1
        month = _previous_month(month)
    return count


def compute_features(
    *,
    as_of_date: date,
    attendance: Iterable[Record] = (),
    academic: Iterable[Record] = (),
    fees: Iterable[Record] = (),
) -> FeatureVector:
    """Compute the exact same features for training snapshots and live serving.

    `attendance`, `academic` and `fees` can contain the student's full history;
    rows after `as_of_date` are ignored.
    """
    as_of = as_date(as_of_date)
    attendance_rows = [row for row in attendance if as_date(row["attendance_date"]) <= as_of]
    academic_rows = [row for row in academic if as_date(row["assessed_on"]) <= as_of]
    fee_rows = [row for row in fees if _month_start(as_date(row["fee_month"])) <= _month_start(as_of)]

    current_start = as_of - timedelta(days=ATTENDANCE_WINDOW_DAYS - 1)
    previous_end = current_start - timedelta(days=1)
    previous_start = previous_end - timedelta(days=ATTENDANCE_WINDOW_DAYS - 1)
    current_attendance = _window(attendance_rows, "attendance_date", current_start, as_of)
    previous_attendance = _window(attendance_rows, "attendance_date", previous_start, previous_end)

    current_counts = _attendance_stats(current_attendance)
    previous_counts = _attendance_stats(previous_attendance)
    current_pct = attendance_percentage(
        current_counts["present"], current_counts["late"], current_counts["absent"]
    )
    previous_pct = attendance_percentage(
        previous_counts["present"], previous_counts["late"], previous_counts["absent"]
    )
    change = (
        round(current_pct - previous_pct, 1)
        if current_pct is not None and previous_pct is not None
        else None
    )

    academic_start = as_of - timedelta(days=59)
    recent_academic = _window(academic_rows, "assessed_on", academic_start, as_of)
    points = _academic_percentages(recent_academic)
    academic_average = round(sum(value for _, value in points) / len(points), 1) if points else None
    low_count = sum(1 for _, value in points if value < 40)

    fee_start_month = _month_start(as_of)
    for _ in range(5):
        fee_start_month = _previous_month(fee_start_month)
    recent_fees = [
        _fee_as_of(row, as_of)
        for row in fee_rows
        if fee_start_month <= _month_start(as_date(row["fee_month"])) <= _month_start(as_of)
    ]
    total_due = sum(fee["due"] for fee in recent_fees)
    total_balance = sum(fee["balance"] for fee in recent_fees)
    outstanding_ratio = round(total_balance / total_due, 3) if total_due > 0 else (0.0 if recent_fees else None)

    missing = []
    if not current_attendance:
        missing.append("attendance")
    if not points:
        missing.append("academic")
    if not recent_fees:
        missing.append("fees")

    return FeatureVector(
        as_of_date=as_of,
        attendance_days_recorded=len(current_attendance),
        attendance_pct_15d=current_pct,
        attendance_pct_previous_15d=previous_pct,
        attendance_change_15d=change,
        absence_streak=_absence_streak(attendance_rows),
        academic_count_60d=len(points),
        academic_average_60d=academic_average,
        academic_trend_30d=_trend_per_30_days(points),
        academic_low_count_60d=low_count,
        fee_months_recorded_6m=len({fee["month"] for fee in recent_fees}),
        fee_overdue_count_6m=sum(1 for fee in recent_fees if fee["overdue"]),
        fee_consecutive_unpaid_months=_consecutive_unpaid(recent_fees),
        fee_outstanding_ratio_6m=outstanding_ratio,
        data_sufficiency="limited" if missing else "ok",
        missing_indicators=tuple(missing),
    )
