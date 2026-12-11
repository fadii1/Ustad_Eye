"""Transparent rule-based baseline. Not a trained model.

Every score comes from the weights and thresholds in BASELINE_CONFIG. There are
no learned parameters and no accuracy metrics. This is a temporary early-warning
heuristic to be reviewed with school staff, not a claim about a real dropout model.
"""

from __future__ import annotations

from typing import Any

from ustaad_ml.types import Factor, FeatureVector, RiskResult

BASELINE_MODEL_VERSION = "baseline-2026-12-09-v1"

BASELINE_CONFIG: dict[str, Any] = {
    "version": BASELINE_MODEL_VERSION,
    "description": (
        "Deterministic early-warning heuristic. Weights and thresholds are expert-judgement "
        "starting points, not values learned from student outcomes."
    ),
    "weights": {"attendance": 0.4, "academic": 0.4, "fees": 0.2},
    "level_thresholds": {"medium": 0.35, "high": 0.80},
    "attendance": {
        "very_low_below": 60,
        "warning_below": 75,
        "drop_high": 20,
        "drop_medium": 10,
        "absence_streak_high": 5,
        "absence_streak_medium": 3,
    },
    "academic": {"very_low_below": 40, "warning_below": 60, "low_score_below": 40},
    "fees": {"overdue_high_count": 3, "unpaid_months_high": 3},
    "limitations": [
        "The weights have not been learned or validated against real dropout outcomes.",
        "Missing records are not evidence of low risk; they make the result provisional.",
        "Scores support human review. They must not be used as the sole reason for action.",
    ],
}


def _fmt(value: float) -> str:
    return f"{value:.0f}" if float(value).is_integer() else f"{value:.1f}"


def _severity(risk: float) -> str:
    if risk >= 0.7:
        return "high"
    if risk >= 0.35:
        return "warning"
    return "info"


def _attendance(features: FeatureVector) -> tuple[float, list[Factor]] | None:
    if "attendance" in features.missing_indicators:
        return None
    factors: list[Factor] = []
    pct = features.attendance_pct_15d
    if pct is None:
        factors.append(
            Factor(
                indicator="attendance",
                code="attendance_no_countable_days",
                message="All recent attendance entries are excused, so a percentage could not be calculated.",
                severity="warning",
            )
        )
        return 0.0, factors

    if pct < 60:
        risk = 1.0
    elif pct < 75:
        risk = 0.75
    elif pct < 85:
        risk = 0.45
    elif pct < 95:
        risk = 0.15
    else:
        risk = 0.0

    factors.append(
        Factor(
            indicator="attendance",
            code="attendance_level",
            message=f"Attendance is {pct:.0f}% over the last 15 days.",
            severity=_severity(risk),
            value=pct,
        )
    )

    change = features.attendance_change_15d
    if change is not None:
        if change <= -20:
            risk = min(1.0, risk + 0.35)
            factors.append(
                Factor(
                    indicator="attendance",
                    code="attendance_sharp_decline",
                    message=(
                        f"Attendance fell sharply from {features.attendance_pct_previous_15d:.0f}% "
                        f"to {pct:.0f}% compared with the previous 15 days."
                    ),
                    severity="high",
                    value=change,
                )
            )
        elif change <= -10:
            risk = min(1.0, risk + 0.2)
            factors.append(
                Factor(
                    indicator="attendance",
                    code="attendance_decline",
                    message=f"Attendance fell by {abs(change):.0f} percentage points from the previous 15 days.",
                    severity="warning",
                    value=change,
                )
            )
        elif change <= -5:
            risk = min(1.0, risk + 0.1)
            factors.append(
                Factor(
                    indicator="attendance",
                    code="attendance_small_decline",
                    message=f"Attendance slipped by {abs(change):.0f} percentage points.",
                    severity="warning",
                    value=change,
                )
            )
        elif change >= 5:
            risk = max(0.0, risk - 0.1)
            factors.append(
                Factor(
                    indicator="attendance",
                    code="attendance_improving",
                    message=f"Attendance improved by {change:.0f} percentage points from the previous 15 days.",
                    severity="info",
                    value=change,
                )
            )

    if features.absence_streak >= 5:
        risk = max(risk, 1.0)
        factors.append(
            Factor(
                indicator="attendance",
                code="long_absence_streak",
                message=f"The student is absent for {features.absence_streak} recorded school days in a row.",
                severity="high",
                value=features.absence_streak,
            )
        )
    elif features.absence_streak >= 3:
        risk = max(risk, 0.75)
        factors.append(
            Factor(
                indicator="attendance",
                code="absence_streak",
                message=f"The student is absent for {features.absence_streak} recorded school days in a row.",
                severity="warning",
                value=features.absence_streak,
            )
        )
    elif features.absence_streak == 2:
        risk = max(risk, 0.45)
        factors.append(
            Factor(
                indicator="attendance",
                code="absence_streak",
                message="The student has been absent for two recorded school days in a row.",
                severity="warning",
                value=2,
            )
        )
    return min(1.0, risk), factors


def _academic(features: FeatureVector) -> tuple[float, list[Factor]] | None:
    if "academic" in features.missing_indicators:
        return None
    factors: list[Factor] = []
    average = features.academic_average_60d
    if average is None:
        return None

    if average < 40:
        risk = 1.0
    elif average < 50:
        risk = 0.8
    elif average < 60:
        risk = 0.55
    elif average < 70:
        risk = 0.3
    elif average < 80:
        risk = 0.12
    else:
        risk = 0.0
    factors.append(
        Factor(
            indicator="academic",
            code="academic_average",
            message=f"The average quiz/test score is {_fmt(average)}% over the last 60 days.",
            severity=_severity(risk),
            value=average,
        )
    )

    trend = features.academic_trend_30d
    if trend is not None:
        if trend <= -15:
            risk = min(1.0, risk + 0.3)
            factors.append(
                Factor(
                    indicator="academic",
                    code="academic_sharp_decline",
                    message=f"Scores are falling by about {abs(trend):.0f} percentage points per month.",
                    severity="high",
                    value=trend,
                )
            )
        elif trend <= -7.5:
            risk = min(1.0, risk + 0.15)
            factors.append(
                Factor(
                    indicator="academic",
                    code="academic_decline",
                    message=f"Scores are trending down by about {abs(trend):.0f} points per month.",
                    severity="warning",
                    value=trend,
                )
            )
        elif trend >= 7.5:
            risk = max(0.0, risk - 0.1)
            factors.append(
                Factor(
                    indicator="academic",
                    code="academic_improving",
                    message=f"Scores are improving by about {trend:.0f} points per month.",
                    severity="info",
                    value=trend,
                )
            )

    if features.academic_low_count_60d >= 3:
        risk = min(1.0, risk + 0.25)
        factors.append(
            Factor(
                indicator="academic",
                code="multiple_low_scores",
                message=f"{features.academic_low_count_60d} assessments were below 40% in the last 60 days.",
                severity="high",
                value=features.academic_low_count_60d,
            )
        )
    elif features.academic_low_count_60d:
        risk = min(1.0, risk + 0.1)
        factors.append(
            Factor(
                indicator="academic",
                code="low_scores",
                message=f"{features.academic_low_count_60d} assessment(s) were below 40% in the last 60 days.",
                severity="warning",
                value=features.academic_low_count_60d,
            )
        )
    return min(1.0, risk), factors


def _fees(features: FeatureVector) -> tuple[float, list[Factor]] | None:
    if "fees" in features.missing_indicators:
        return None
    factors: list[Factor] = []
    overdue = features.fee_overdue_count_6m
    if overdue >= 3:
        risk = 1.0
    elif overdue == 2:
        risk = 0.75
    elif overdue == 1:
        risk = 0.5
    else:
        risk = 0.0
    factors.append(
        Factor(
            indicator="fees",
            code="fee_overdue_count",
            message=(
                f"{overdue} fee month(s) are overdue in the last 6 months."
                if overdue
                else "No overdue fee months in the last 6 months."
            ),
            severity=_severity(risk),
            value=overdue,
        )
    )

    if features.fee_consecutive_unpaid_months >= 3:
        risk = max(risk, 0.85)
        factors.append(
            Factor(
                indicator="fees",
                code="fee_unpaid_streak",
                message=f"Fees have been unpaid for {features.fee_consecutive_unpaid_months} months in a row.",
                severity="high",
                value=features.fee_consecutive_unpaid_months,
            )
        )
    elif features.fee_consecutive_unpaid_months == 2:
        risk = max(risk, 0.6)
        factors.append(
            Factor(
                indicator="fees",
                code="fee_unpaid_streak",
                message="Fees have been unpaid for two months in a row.",
                severity="warning",
                value=2,
            )
        )
    elif features.fee_consecutive_unpaid_months == 1:
        risk = max(risk, 0.3)

    ratio = features.fee_outstanding_ratio_6m
    if ratio is not None and ratio >= 0.75:
        risk = max(risk, 0.8)
        factors.append(
            Factor(
                indicator="fees",
                code="fee_balance_high",
                message=f"{ratio * 100:.0f}% of the fees billed in the last 6 months is still unpaid.",
                severity="high",
                value=ratio,
            )
        )
    elif ratio is not None and ratio >= 0.5:
        risk = max(risk, 0.55)
        factors.append(
            Factor(
                indicator="fees",
                code="fee_balance_medium",
                message=f"{ratio * 100:.0f}% of the fees billed in the last 6 months is still unpaid.",
                severity="warning",
                value=ratio,
            )
        )
    elif ratio is not None and ratio > 0:
        risk = max(risk, 0.15)
    return min(1.0, risk), factors


class BaselineRiskEngine:
    model_type = "baseline_rules"
    model_version = BASELINE_MODEL_VERSION

    def predict(self, features: FeatureVector) -> RiskResult:
        factors: list[Factor] = []
        weighted = 0.0
        total_weight = 0.0
        severe = False

        for indicator, weight, evaluator in (
            ("attendance", BASELINE_CONFIG["weights"]["attendance"], _attendance),
            ("academic", BASELINE_CONFIG["weights"]["academic"], _academic),
            ("fees", BASELINE_CONFIG["weights"]["fees"], _fees),
        ):
            result = evaluator(features)
            if result is None:
                factors.append(
                    Factor(
                        indicator=indicator,
                        code=f"{indicator}_missing",
                        message=_missing_message(indicator),
                        severity="warning",
                    )
                )
                continue
            risk, indicator_factors = result
            weighted += weight * risk
            total_weight += weight
            factors.extend(indicator_factors)

        score = round(weighted / total_weight, 4) if total_weight else 0.0
        severe = _has_severe_signal(features)
        if severe:
            level = "high"
        elif score >= BASELINE_CONFIG["level_thresholds"]["high"]:
            level = "high"
        elif score >= BASELINE_CONFIG["level_thresholds"]["medium"]:
            level = "medium"
        else:
            level = "low"

        if features.data_sufficiency == "limited":
            factors.append(
                Factor(
                    indicator="data",
                    code="limited_data",
                    message=(
                        "This result is provisional because some records are missing. "
                        "Missing information is not treated as good news."
                    ),
                    severity="warning",
                    value=list(features.missing_indicators),
                )
            )
        if total_weight == 0:
            factors.append(
                Factor(
                    indicator="data",
                    code="no_data",
                    message=(
                        "There are not enough records to make a meaningful assessment. "
                        "The Low label here only means no warning signal was found in the available data."
                    ),
                    severity="warning",
                )
            )
        if not any(factor.indicator == "data" for factor in factors) and level == "low":
            factors.append(
                Factor(
                    indicator="data",
                    code="no_major_warning",
                    message="The available attendance, score and fee records show no major warning signs.",
                    severity="info",
                )
            )

        return RiskResult(
            risk_level=level,
            risk_score=score,
            data_sufficiency=features.data_sufficiency,
            features=features.to_dict(),
            explanation=factors,
            model_type=self.model_type,
            model_version=self.model_version,
        )


def _has_severe_signal(features: FeatureVector) -> bool:
    """Signals that force the High label even when the weighted score is lower."""
    return (
        (features.attendance_pct_15d is not None and features.attendance_pct_15d < 60)
        or features.absence_streak >= 5
        or (features.academic_average_60d is not None and features.academic_average_60d < 40)
        or features.fee_overdue_count_6m >= 3
    )


def _missing_message(indicator: str) -> str:
    return {
        "attendance": "No attendance records in the last 15 days, so attendance could not be assessed.",
        "academic": "No quiz or test scores in the last 60 days, so academic progress could not be assessed.",
        "fees": "No fee records in the last 6 months, so fee patterns could not be assessed.",
    }[indicator]
