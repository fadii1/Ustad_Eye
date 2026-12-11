from __future__ import annotations

from datetime import date

from ustaad_ml.baseline import BASELINE_CONFIG, BASELINE_MODEL_VERSION, BaselineRiskEngine
from ustaad_ml.features import compute_features

AS_OF = date(2026, 12, 9)


def healthy_features():
    return compute_features(
        as_of_date=AS_OF,
        attendance=[{"attendance_date": "2026-12-08", "status": "present"}],
        academic=[
            {"assessed_on": "2026-11-01", "score": 85, "max_score": 100},
            {"assessed_on": "2026-12-01", "score": 90, "max_score": 100},
        ],
        fees=[{
            "fee_month": "2026-12-01", "due_date": "2026-12-10",
            "amount_due": 5000, "amount_paid": 5000,
        }],
    )


def at_risk_features():
    return compute_features(
        as_of_date=AS_OF,
        attendance=[
            {"attendance_date": "2026-12-08", "status": "absent"},
            {"attendance_date": "2026-12-07", "status": "absent"},
            {"attendance_date": "2026-12-06", "status": "absent"},
            {"attendance_date": "2026-12-05", "status": "absent"},
            {"attendance_date": "2026-12-04", "status": "absent"},
        ],
        academic=[
            {"assessed_on": "2026-11-20", "score": 35, "max_score": 100},
            {"assessed_on": "2026-12-01", "score": 30, "max_score": 100},
        ],
        fees=[
            {"fee_month": "2026-10-01", "due_date": "2026-10-10", "amount_due": 1000, "amount_paid": 0},
            {"fee_month": "2026-11-01", "due_date": "2026-11-10", "amount_due": 1000, "amount_paid": 0},
            {"fee_month": "2026-12-01", "due_date": "2026-12-10", "amount_due": 1000, "amount_paid": 0},
        ],
    )


def test_model_identity_and_config_are_explicit():
    engine = BaselineRiskEngine()
    result = engine.predict(healthy_features())
    assert engine.model_type == "baseline_rules"
    assert engine.model_version == BASELINE_MODEL_VERSION
    assert BASELINE_CONFIG["weights"] == {"attendance": 0.4, "academic": 0.4, "fees": 0.2}
    assert "accuracy" not in BASELINE_CONFIG
    assert result.model_type == "baseline_rules"


def test_healthy_student_is_low_risk_and_explained():
    result = BaselineRiskEngine().predict(healthy_features())
    assert result.risk_level == "low"
    assert result.risk_score < 0.35
    assert result.data_sufficiency == "ok"
    messages = " ".join(factor.message for factor in result.explanation)
    assert "Attendance is 100%" in messages
    assert "average quiz/test score is 87.5%" in messages
    assert "No overdue fee months" in messages


def test_multiple_severe_signals_are_high_risk():
    result = BaselineRiskEngine().predict(at_risk_features())
    assert result.risk_level == "high"
    assert result.risk_score >= 0.65
    messages = " ".join(factor.message for factor in result.explanation)
    assert "5 recorded school days in a row" in messages
    assert "average quiz/test score is 32.5%" in messages
    assert "2 fee month(s) are overdue" in messages


def test_missing_data_is_limited_and_does_not_become_high_risk():
    features = compute_features(as_of_date=AS_OF)
    result = BaselineRiskEngine().predict(features)
    assert result.risk_level == "low"
    assert result.risk_score == 0.0
    assert result.data_sufficiency == "limited"
    assert len(result.explanation) >= 4
    assert any(factor.code == "no_data" for factor in result.explanation)
    assert any("not enough records" in factor.message for factor in result.explanation)


def test_one_missing_indicator_still_scores_available_indicators():
    features = compute_features(
        as_of_date=AS_OF,
        attendance=[{"attendance_date": "2026-12-08", "status": "absent"}],
        academic=[{"assessed_on": "2026-12-01", "score": 20, "max_score": 100}],
    )
    result = BaselineRiskEngine().predict(features)
    assert result.data_sufficiency == "limited"
    assert "fees" in features.missing_indicators
    assert any(factor.indicator == "fees" for factor in result.explanation)
    assert result.risk_level in {"medium", "high"}


def test_prediction_is_deterministic():
    engine = BaselineRiskEngine()
    first = engine.predict(at_risk_features()).to_dict()
    second = engine.predict(at_risk_features()).to_dict()
    assert first == second


def test_medium_threshold():
    features = compute_features(
        as_of_date=AS_OF,
        attendance=[{"attendance_date": "2026-12-08", "status": "present"}],
        academic=[{"assessed_on": "2026-12-01", "score": 55, "max_score": 100}],
        fees=[{
            "fee_month": "2026-12-01", "due_date": "2026-12-10",
            "amount_due": 1000, "amount_paid": 0,
        }],
    )
    result = BaselineRiskEngine().predict(features)
    assert result.risk_level == "medium"
    assert 0.35 <= result.risk_score < 0.80


def test_score_between_old_and_new_high_cutoff_is_medium():
    """0.65 to 0.80 used to be High; without a severe signal it is now Medium."""
    from ustaad_ml.baseline import BASELINE_CONFIG

    assert BASELINE_CONFIG["level_thresholds"] == {"medium": 0.35, "high": 0.80}
