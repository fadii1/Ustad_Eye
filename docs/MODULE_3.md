# Module 3: Academic Data

## What was built

### Attendance
- One record per student per day: Present, Absent, Late or Excused.
- Class roll-call page, bulk save/upsert and later corrections.
- Student history and summary.
- Percentage rule: `(present + late) / (present + late + absent)`. Excused days are excluded. No countable days returns `null`, not a misleading 0%.

### Quiz and test scores
- Individual and whole-class entry.
- Subject, Quiz/Test type, title, score, maximum and date.
- Stored raw scores; API derives the percentage. Score cannot exceed maximum.
- Search/filter, corrections, student history and average percentage.

### Fees
- One record per student per month, with amount due, amount paid and due date.
- Individual entry and class-month generation. Re-running class generation skips existing records instead of overwriting them.
- Status is derived: Paid when fully paid, Overdue when unpaid and past due, Pending otherwise.
- Reads use the `fee_records_current` view, so a pending fee becomes overdue as time passes even if no scheduled job ran.
- Student history and totals for due, paid and balance.

## Authorization
- Administrators read and write school-wide; only administrators delete records.
- Teachers read and write only for students in assigned classes.
- Every write is stamped with the signed-in user's profile id. RLS rejects forged `recorded_by` values.
- Database triggers also reject cross-school student/recorder combinations, protecting service-role imports and jobs.

## Files
- Migration: `supabase/migrations/20261205000003_academic_data.sql`
- Backend schemas/services/endpoints: `backend/app/schemas/academic.py`, `backend/app/services/{attendance,academic,fees}.py`, `backend/app/api/v1/endpoints/`
- Frontend: `frontend/src/pages/{attendance,academic,fees}/`, record forms under `frontend/src/components/`, student summaries in `StudentRecords.jsx`

## Testing
- Database tests cover constraints, RLS, recorder stamping, fee status over time and attendance percentage rules.
- API integration tests cover all CRUD/bulk flows, school/class boundaries and admin-only deletes.
- Frontend tests cover roll calls, class score entry, fee generation/payment, errors, empty/loading states and teacher/admin differences.
- A real-browser run exercises the full React → FastAPI → PostgREST → PostgreSQL path with 18 checks.
