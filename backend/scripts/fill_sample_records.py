"""Fill empty attendance, score and fee records for a school's active students with sample data.

    python -m scripts.fill_sample_records --school-code GVS           # fill gaps, then recalculate risk
    python -m scripts.fill_sample_records --school-code GVS --remove  # delete everything this added

Only gaps are filled: an existing attendance day or fee month is never changed.
Every added row is tagged so --remove deletes exactly these rows:
attendance remarks "sample-fill", score titles starting "Sample fill", and fee
row ids saved to backend/.tools/sample_fill_fees.json (git-ignored).
"""

from __future__ import annotations

import argparse
import json
import random
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path
from uuid import UUID

from app.core.config import get_settings
from app.db.admin_client import create_service_client
from app.db.clients import close_http_client, get_http_client
from app.services.risk import RiskService

TAG = "sample-fill"
TITLE = "Sample fill"
FEE_IDS = Path(__file__).resolve().parents[1] / ".tools" / "sample_fill_fees.json"
SUBJECTS = ["Mathematics", "English", "Science", "Urdu"]


def chunks(rows, size=500):
    for i in range(0, len(rows), size):
        yield rows[i : i + size]


def active_students(db, school_id):
    ids, start = [], 0
    while True:
        rows = (
            db.from_("students")
            .select("id")
            .eq("school_id", school_id)
            .eq("status", "active")
            .range(start, start + 999)
            .execute()
            .data
        )
        ids += [r["id"] for r in rows]
        if len(rows) < 1000:
            return ids
        start += 1000


def profile(rng):
    """Mostly steady students, some slipping, a few in clear trouble."""
    roll = rng.random()
    if roll < 0.05:
        return 0.55, (25, 45), 2
    if roll < 0.18:
        return 0.75, (40, 60), 1
    return 0.95, (60, 95), 0


def fill(db, school_id, admin_id):
    rng = random.Random(11)  # noqa: S311  (repeatable sample data, not security)
    today = date.today()
    days = [today - timedelta(days=n) for n in range(15) if (today - timedelta(days=n)).weekday() < 5]
    months = [date(today.year, today.month, 1)]
    prev = months[0] - timedelta(days=1)
    months.insert(0, date(prev.year, prev.month, 1))

    attendance, scores, fees = [], [], []
    for sid in active_students(db, school_id):
        rate, (lo, hi), unpaid = profile(rng)
        for d in days:
            status = "present" if rng.random() < rate else "absent"
            attendance.append(
                {
                    "student_id": sid,
                    "attendance_date": d.isoformat(),
                    "status": status,
                    "remarks": TAG,
                    "recorded_by": admin_id,
                }
            )
        for i, subject in enumerate(rng.sample(SUBJECTS, 2)):
            scores.append(
                {
                    "student_id": sid,
                    "subject": subject,
                    "assessment_type": "quiz",
                    "title": f"{TITLE} {subject} quiz",
                    "score": rng.randint(lo, hi),
                    "max_score": 100,
                    "assessed_on": (today - timedelta(days=3 + 7 * i)).isoformat(),
                    "recorded_by": admin_id,
                }
            )
        for n, month in enumerate(months):
            fees.append(
                {
                    "student_id": sid,
                    "fee_month": month.isoformat(),
                    "amount_due": 5000,
                    "amount_paid": 0 if n < unpaid else 5000,
                    "due_date": min(month + timedelta(days=9), today).isoformat(),
                    "recorded_by": admin_id,
                }
            )

    for batch in chunks(attendance):
        db.from_("attendance_records").upsert(
            batch, on_conflict="student_id,attendance_date", ignore_duplicates=True
        ).execute()
    for batch in chunks(scores):
        db.from_("academic_records").insert(batch).execute()
    fee_ids = json.loads(FEE_IDS.read_text()) if FEE_IDS.exists() else []
    for batch in chunks(fees):
        added = (
            db.from_("fee_records")
            .upsert(batch, on_conflict="student_id,fee_month", ignore_duplicates=True)
            .execute()
            .data
        )
        fee_ids += [row["id"] for row in added]
    FEE_IDS.parent.mkdir(exist_ok=True)
    FEE_IDS.write_text(json.dumps(fee_ids))
    print(f"Filled up to {len(attendance)} attendance days, {len(scores)} scores, {len(fees)} fee months.")


def remove(db):
    db.from_("attendance_records").delete().eq("remarks", TAG).execute()
    db.from_("academic_records").delete().like("title", f"{TITLE}%").execute()
    fee_ids = json.loads(FEE_IDS.read_text()) if FEE_IDS.exists() else []
    for batch in chunks(fee_ids, 200):
        db.from_("fee_records").delete().in_("id", batch).execute()
    FEE_IDS.unlink(missing_ok=True)
    print(f"Removed sample attendance, scores and {len(fee_ids)} fee records.")


def recalculate(db, school_id, admin_id):
    service = RiskService(db, db, school_id=UUID(school_id), actor_id=UUID(admin_id))

    def one(sid):
        try:
            return service.recalculate(UUID(sid)).risk_level
        except Exception as exc:  # report and keep going
            return f"error {type(exc).__name__}"

    with ThreadPoolExecutor(8) as pool:
        levels = Counter(pool.map(one, active_students(db, school_id)))
    print("Risk now:", dict(levels))


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--school-code", required=True)
    parser.add_argument("--remove", action="store_true")
    args = parser.parse_args(argv)
    http = get_http_client()
    try:
        db = create_service_client(get_settings(), http)
        school_id = db.from_("schools").select("id").eq("code", args.school_code).execute().data[0]["id"]
        admin_id = (
            db.from_("profiles")
            .select("id")
            .eq("school_id", school_id)
            .eq("role", "admin")
            .limit(1)
            .execute()
            .data[0]["id"]
        )
        if args.remove:
            remove(db)
        else:
            fill(db, school_id, admin_id)
        recalculate(db, school_id, admin_id)
        return 0
    finally:
        close_http_client()


if __name__ == "__main__":
    raise SystemExit(main())
