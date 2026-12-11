"""Add a class of clearly marked sample students to try the risk model, or remove it.

    python -m scripts.seed_sample_students --school-code GVS          # add and calculate risk
    python -m scripts.seed_sample_students --school-code GVS --remove # delete the sample class and students

Everything lives in one class named "Sample risk test"; deleting its students cascades
to their attendance, scores, fees, risk predictions and intervention cases.
"""

from __future__ import annotations

import argparse
import random
import sys
from datetime import date, timedelta
from uuid import UUID

from app.core.config import get_settings
from app.db.admin_client import create_service_client
from app.db.clients import close_http_client, get_http_client
from app.services.risk import RiskService

CLASS_NAME = "Sample risk test"

# name, gender, attendance rate (older 15 days, last 15 days), score % range,
# overdue fee months, days of history
PROFILES = [
    ("Ayesha Raza", "female", (0.92, 0.45), (25, 40), 3, 45),
    ("Bilal Khan", "male", (0.85, 0.55), (30, 45), 2, 45),
    ("Usman Tariq", "male", (0.80, 0.50), (45, 60), 3, 45),
    ("Hira Saleem", "female", (0.90, 0.72), (50, 62), 1, 45),
    ("Danish Ali", "male", (0.88, 0.70), (45, 58), 1, 45),
    ("Mehwish Iqbal", "female", (0.78, 0.74), (52, 64), 2, 45),
    ("Saad Ahmed", "male", (0.86, 0.76), (40, 55), 0, 45),
    ("Zainab Noor", "female", (0.97, 0.96), (78, 92), 0, 45),
    ("Hamza Shah", "male", (0.95, 0.93), (70, 85), 0, 45),
    ("Fatima Butt", "female", (0.92, 0.94), (82, 95), 0, 45),
    ("Ali Hassan", "male", (0.90, 0.91), (65, 80), 0, 45),
    ("Sana Malik", "female", (0.0, 0.90), (0, 0), 0, 6),  # joined this week: too little data
]


def school_days(start: date, end: date) -> list[date]:
    days, d = [], start
    while d <= end:
        if d.weekday() < 5:
            days.append(d)
        d += timedelta(days=1)
    return days


def month_start(d: date, back: int) -> date:
    y, m = d.year, d.month - back
    while m <= 0:
        m += 12
        y -= 1
    return date(y, m, 1)


def remove(db, school_id: str) -> None:
    classes = (
        db.from_("classes").select("id").eq("school_id", school_id).eq("name", CLASS_NAME).execute().data
    )
    for c in classes:
        db.from_("students").delete().eq("class_id", c["id"]).execute()
        db.from_("classes").delete().eq("id", c["id"]).execute()
    print(f"Removed {len(classes)} sample class(es) and their students.")


def seed(db, service_db, school_id: str, admin_id: str) -> None:
    remove(db, school_id)
    today = date.today()
    year = (
        f"{today.year}-{str(today.year + 1)[-2:]}"
        if today.month >= 4
        else f"{today.year - 1}-{str(today.year)[-2:]}"
    )
    cls = (
        db.from_("classes")
        .insert({"school_id": school_id, "name": CLASS_NAME, "section": None, "academic_year": year})
        .execute()
        .data[0]
    )
    rng = random.Random(7)  # noqa: S311  (repeatable sample data, not security)
    ids = []
    for n, (name, gender, (old_rate, new_rate), (lo, hi), overdue, history) in enumerate(PROFILES, 1):
        student = (
            db.from_("students")
            .insert(
                {
                    "school_id": school_id,
                    "class_id": cls["id"],
                    "roll_number": f"S-{n:02d}",
                    "full_name": name,
                    "gender": gender,
                    "guardian_name": "Sample guardian",
                    "guardian_phone": "0300 0000000",
                    "enrollment_date": (today - timedelta(days=history)).isoformat(),
                }
            )
            .execute()
            .data[0]
        )
        sid = student["id"]
        ids.append(sid)

        attendance = []
        for d in school_days(today - timedelta(days=history - 1), today):
            rate = new_rate if (today - d).days < 15 else old_rate
            status = "present" if rng.random() < rate else "absent"
            if status == "present" and rng.random() < 0.05:
                status = "late"
            attendance.append(
                {
                    "student_id": sid,
                    "attendance_date": d.isoformat(),
                    "status": status,
                    "recorded_by": admin_id,
                }
            )
        db.from_("attendance_records").insert(attendance).execute()

        if hi:
            scores = []
            for i, subject in enumerate(["Mathematics", "English", "Science", "Urdu"]):
                for k in range(2):
                    scores.append(
                        {
                            "student_id": sid,
                            "subject": subject,
                            "assessment_type": "quiz" if k == 0 else "test",
                            "title": f"{subject} {'quiz' if k == 0 else 'test'}",
                            "score": rng.randint(lo, hi),
                            "max_score": 100,
                            "assessed_on": (today - timedelta(days=5 + 10 * i + 20 * k)).isoformat(),
                            "recorded_by": admin_id,
                        }
                    )
            db.from_("academic_records").insert(scores).execute()

        if history > 30:
            fees = []
            for back in range(4):
                fm = month_start(today, back + 1)
                unpaid = back < overdue
                fees.append(
                    {
                        "student_id": sid,
                        "fee_month": fm.isoformat(),
                        "amount_due": 5000,
                        "amount_paid": 0 if unpaid else 5000,
                        "due_date": (fm + timedelta(days=9)).isoformat(),
                        "recorded_by": admin_id,
                    }
                )
            db.from_("fee_records").insert(fees).execute()

    service = RiskService(service_db, service_db, school_id=UUID(school_id), actor_id=UUID(admin_id))
    print(f"Added class '{CLASS_NAME}' with {len(ids)} students. Risk results:")
    for sid, profile in zip(ids, PROFILES, strict=True):
        result = service.recalculate(UUID(sid))
        print(
            f"  {profile[0]:<15} {result.risk_level:<7} "
            f"score {result.risk_score:.2f}  {result.data_sufficiency}"
        )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--school-code", required=True)
    parser.add_argument("--remove", action="store_true")
    args = parser.parse_args(argv)
    settings = get_settings()
    http = get_http_client()
    try:
        db = create_service_client(settings, http)
        schools = db.from_("schools").select("id").eq("code", args.school_code).execute().data
        if not schools:
            print(f"No school with code {args.school_code}.", file=sys.stderr)
            return 1
        school_id = schools[0]["id"]
        if args.remove:
            remove(db, school_id)
            return 0
        admins = (
            db.from_("profiles")
            .select("id")
            .eq("school_id", school_id)
            .eq("role", "admin")
            .limit(1)
            .execute()
            .data
        )
        seed(db, db, school_id, admins[0]["id"])
        return 0
    finally:
        close_http_client()


if __name__ == "__main__":
    raise SystemExit(main())
