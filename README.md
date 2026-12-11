# Early Bell (formerly Ustaad's Eye): AI-Based Dropout Risk Early Warning System

A web app that helps schools spot students at risk of dropping out, using attendance, quiz and test scores, and fee payment status.

**Stack:** React (Vite, Tailwind) · FastAPI · Supabase (PostgreSQL, Auth, Row Level Security) · scikit-learn (later module)

**Status:** Modules 1-4 of 7 (Foundation, Authentication, Student Management, Academic Data and Risk Prediction) are built. See [docs/PLAN.md](docs/PLAN.md) for the full design and roadmap.

| Module | State |
|--------|-------|
| 1. Foundation and Authentication | Done |
| 2. Student Management | Done |
| 3. Academic Data (attendance, scores, fees) | Done |
| 4. AI Risk Prediction | Done (transparent baseline; no trained-accuracy claim) |
| 5. Dashboards | Not started |
| 6. Intervention System | Not started |
| 7. Reports and Hardening | Not started |

## What works today

- Sign in and out with Supabase Auth, forgot-password, choosing a new password after an invite or temporary password.
- Two roles, **administrator** and **teacher**, enforced in the database (RLS), in the API and in the page routes.
- Administrators create, edit, deactivate and reactivate teacher accounts, and reset passwords.
- Classes and sections: create, edit, delete, assign teachers and view rosters.
- Students: add, edit, search and filter, assign to a class, change enrollment status (active, dropped out, transferred, graduated) or delete. Student profile pages show personal, guardian, class and record summaries.
- Daily attendance: mark a whole class present/absent/late/excused, correct a saved day and view student history. Late counts as present; excused days do not affect the percentage.
- Quiz and test scores: individual entry, whole-class entry, corrections, filters and per-student averages.
- Fees: add one record or generate a month for a class; record partial/full payments. Paid, pending and overdue status is derived from amounts and due dates, including when time passes.
- Risk analysis: a transparent baseline scores attendance, academic and fee signals, with a plain-language explanation for every prediction. It is clearly labeled as a baseline and claims no accuracy.
- Risk page: Low/Medium/High counts, filters, per-student recalculation and recalculating all visible active students. Limited data is shown as a provisional state instead of being treated as low risk.
- Prediction history is stored so changes can be reviewed later. A model registry prevents synthetic models from being activated and prevents a baseline from having accuracy metrics.
- Teachers see only assigned classes and their students. Student/class management is read-only for teachers; they can record attendance, scores, fees and recalculate risk. Only administrators can delete academic records.
- A flagged demo school shows a permanent "DEMO DATA" banner.
- Responsive layout (desktop sidebar, phone menu), keyboard and screen-reader friendly dialogs and forms.

Analytics dashboards, intervention alerts and reports are **not built yet**. The dashboard pages are navigation pages and make no statistical claims. The risk page uses a deterministic baseline; it does not display a trained-model accuracy.

## Folder map

```
supabase/migrations/   database: tables, RLS policies (apply in order)
backend/               FastAPI app, tests, first-admin script
frontend/              React app
docs/PLAN.md           architecture, schema, API design, roadmap
ml/                    risk features, baseline engine and training pipeline
```

## First-time setup

You need: Python 3.11+, Node.js 20+, a free [Supabase](https://supabase.com) project.

### 1. Supabase project

1. Create a project. In **Project Settings → API**, note the *Project URL*, the *anon / publishable* key and the *service_role / secret* key.
2. **Authentication → Sign In / Providers**: turn **off** "Allow new users to sign up". Accounts are created only by administrators.
3. **Authentication → URL Configuration**: set *Site URL* to `http://localhost:5173` and add `http://localhost:5173/**` to *Redirect URLs* (add your real address later).
4. Apply the database. Either paste each file from `supabase/migrations/` into the **SQL Editor** in order, or use the CLI:
   ```powershell
   npx supabase init            # once; creates supabase/config.toml
   npx supabase link --project-ref YOUR-PROJECT-REF
   npx supabase db push
   ```
5. Optional, for invitation emails: **Authentication → SMTP Settings** and add your own SMTP provider. Supabase's built-in email only reaches your own team and is limited to a few messages per hour. Without SMTP, use the "temporary password" option when adding teachers.

### 2. Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1          # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
Copy-Item .env.example .env           # then edit .env
```

Fill in `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`. Set `SUPABASE_JWT_SECRET` only if your project still uses the legacy JWT secret.
**The service role key belongs only in `backend/.env`.** It bypasses all security rules.

Create the school and its first administrator (password is typed at a hidden prompt):

```powershell
python -m scripts.create_first_admin --school-name "Green Valley School" --school-code GVS `
  --email principal@example.com --name "Ayesha Khan"
```

Run the API (Swagger docs at http://localhost:8000/docs):

```powershell
uvicorn app.main:create_app --factory --reload --no-access-log
```

### 3. Frontend

```powershell
cd frontend
npm install
Copy-Item .env.example .env.local     # then edit .env.local
npm run dev
```

Open http://localhost:5173 and sign in as the administrator. If `.env.local` is missing or incomplete, the app shows a "Setup needed" page listing what to fill in.

## Try Module 1

1. Sign in as the administrator, open **Teachers**, press **Add teacher**, choose *temporary password*.
2. Copy the one-time password. Sign out, then sign in as the new teacher. You are asked to choose your own password first.
3. As the teacher, open `/admin/teachers` by typing it in the address bar. You see "You do not have access". In Swagger, `GET /api/v1/teachers` with the teacher's token returns 403.
4. As the administrator, deactivate the teacher. They are signed out and cannot sign in again.

For Module 2, add a class under **Classes**, assign the teacher, then add a student to that class. Sign in as the teacher: **My classes** and **Students** show only that class and its students, with no student-management buttons.

For Module 3:
1. Open **Attendance**, choose a class and day, mark each student, and save. Reopen the same day to correct it.
2. Open **Scores**. Add one quiz or test, then use **Class entry** to enter a whole class at once.
3. Open **Fees**. Use **Generate for a class**, then edit one record to add a partial payment or mark it paid.
4. Open a student profile. Attendance, average score and fee balance show real stored records.

For Module 4:
1. Open **Dropout risk**. The page says `Rule-based baseline` and makes no accuracy claim.
2. Press **Recalculate all**. Students with records receive Low, Medium or High risk with reasons. A student with missing records is marked **Limited data** / **Not enough data**.
3. Open a student profile. The risk card shows the score, the factors behind it, and previous analyses.

## Running the tests

```powershell
# Backend (from backend/, venv active)
pip install -r requirements-dev.txt
pytest                      # unit + database + integration
ruff check .

# Frontend (from frontend/)
npm run test:run
npm run lint
npm run build
```

ML feature, baseline and training-gate tests (from the repository root):
```powershell
backend\.venv\Scripts\python.exe -m pip install -r ml\requirements-train.txt
cd ml
..\backend\.venv\Scripts\python.exe -m pytest
```

The database and integration tests need **no Docker and no Supabase account**. They start an embedded PostgreSQL, apply the real migrations on top of a tiny Supabase stand-in (`backend/tests/db/supabase_shim.sql`) and test Row Level Security as each role.

The integration tests also run **PostgREST**, the data API Supabase uses. Without its binary they are skipped (the unit and database tests still run). To enable them:

- Download PostgREST v12.2.3 from <https://github.com/PostgREST/postgrest/releases/tag/v12.2.3> (`windows-x64.zip`, or `linux-static-x64.tar.xz`).
- Put the executable at `backend/.tools/postgrest/postgrest.exe` (or `.../postgrest`), or set the `POSTGREST_BIN` environment variable to its path.

What the tests do **not** cover: the real Supabase Auth service and a real Supabase project. Those are replaced by a fake in tests, so the first run against your own project is the true end-to-end check.

## Security notes

- The browser holds only the public anon key. The service role key exists only in `backend/.env`.
- A user's role is read from the `profiles` table, never from the token's editable metadata.
- Row Level Security is on for every table. The API reads and writes as the signed-in user, so the database enforces school and class boundaries even if an endpoint has a bug.
- Deactivating a teacher bans their Supabase login and blocks their still-valid token on the next request.
- Logs never contain tokens, query strings or personal details. API responses are sent with `Cache-Control: no-store`.
- Temporary passwords are shown once and never stored.
