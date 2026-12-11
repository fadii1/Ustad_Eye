from __future__ import annotations

from datetime import date, timedelta

from ustaad_ml.features import compute_features

AS_OF = date(2026, 12, 9)


def day(offset: int) -> date:
    return AS_OF + timedelta(days=offset)


def attendance(offset: int, status: str):
    return {"attendance_date": day(offset).isoformat(), "status": status}


def test_windows_and_late_excused_rules():
    rows = [
        attendance(-1, "present"),
        attendance(-2, "late"),
        attendance(-3, "excused"),
        attendance(-16, "present"),
        attendance(-17, "absent"),
        attendance(-31, "absent"),  # older than both 15-day windows: ignored
        attendance(1, "absent"),  # future: must be ignored
    ]
    features = compute_features(as_of_date=AS_OF, attendance=rows)
    # Current window: present + late, excused ignored -> 100%.
    # Previous window: present + absent -> 50%.
    assert features.attendance_pct_15d == 100.0
    assert features.attendance_pct_previous_15d == 50.0
    assert features.attendance_change_15d == 50.0
    assert features.data_sufficiency == "limited"
    assert set(features.missing_indicators) == {"academic", "fees"}


def test_future_rows_do_not_leak():
    features = compute_features(
        as_of_date=AS_OF,
        attendance=[attendance(1, "absent"), attendance(2, "absent")],
        academic=[{"assessed_on": day(3).isoformat(), "score": 0, "max_score": 100}],
        fees=[{"fee_month": day(40).isoformat(), "amount_due": 100, "amount_paid": 0, "due_date": day(30).isoformat()}],
    )
    assert features.attendance_days_recorded == 0
    assert features.academic_count_60d == 0
    assert features.fee_months_recorded_6m == 0
    assert features.missing_indicators == ("attendance", "academic", "fees")


def test_absence_streak_counts_latest_absent_records():
    rows = [attendance(-1, "absent"), attendance(-2, "absent"), attendance(-3, "present"), attendance(-4, "absent")]
    assert compute_features(as_of_date=AS_OF, attendance=rows).absence_streak == 2


def test_academic_average_trend_and_low_scores():
    rows = [
        {"assessed_on": day(-50).isoformat(), "score": 80, "max_score": 100},
        {"assessed_on": day(-20).isoformat(), "score": 60, "max_score": 100},
        {"assessed_on": day(-1).isoformat(), "score": 30, "max_score": 100},
    ]
    features = compute_features(as_of_date=AS_OF, academic=rows)
    assert features.academic_average_60d == 56.7
    assert features.academic_trend_30d is not None and features.academic_trend_30d < 0
    assert features.academic_low_count_60d == 1


def test_single_academic_date_has_no_trend():
    features = compute_features(
        as_of_date=AS_OF,
        academic=[
            {"assessed_on": day(-2).isoformat(), "score": 50, "max_score": 100},
            {"assessed_on": day(-2).isoformat(), "score": 60, "max_score": 100},
        ],
    )
    assert features.academic_trend_30d is None


def test_fee_status_as_of_date_and_unpaid_streak():
    def fee(month_offset: int, due_offset: int, due: float, paid: float):
        return {
            "fee_month": day(month_offset).replace(day=1).isoformat(),
            "due_date": day(due_offset).isoformat(),
            "amount_due": due,
            "amount_paid": paid,
        }

    rows = [
        fee(-60, -55, 1000, 1000),  # paid
        fee(-30, -25, 1000, 0),     # overdue
        fee(0, -5, 1000, 0),        # overdue
        fee(40, 50, 1000, 0),       # future month: excluded
    ]
    features = compute_features(as_of_date=AS_OF, fees=rows)
    assert features.fee_months_recorded_6m == 3
    assert features.fee_overdue_count_6m == 2
    assert features.fee_consecutive_unpaid_months == 2
    assert features.fee_outstanding_ratio_6m == round(2000 / 3000, 3)


def test_due_date_after_as_of_is_not_overdue():
    rows = [{
        "fee_month": AS_OF.replace(day=1).isoformat(),
        "due_date": day(5).isoformat(),
        "amount_due": 100,
        "amount_paid": 0,
    }]
    features = compute_features(as_of_date=AS_OF, fees=rows)
    assert features.fee_overdue_count_6m == 0
    assert features.fee_consecutive_unpaid_months == 1


def test_sufficient_data_requires_all_three_indicators():
    features = compute_features(
        as_of_date=AS_OF,
        attendance=[attendance(-1, "present")],
        academic=[{"assessed_on": day(-1).isoformat(), "score": 70, "max_score": 100}],
        fees=[{
            "fee_month": AS_OF.replace(day=1).isoformat(),
            "due_date": day(-1).isoformat(),
            "amount_due": 100,
            "amount_paid": 100,
        }],
    )
    assert features.data_sufficiency == "ok"
    assert features.missing_indicators == ()
