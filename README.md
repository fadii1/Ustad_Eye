<p align="center"><img src="frontend/public/favicon.svg" width="56" alt=""></p>

<h1 align="center">Early Bell</h1>

<p align="center"><b>See who is slipping before they leave.</b><br>
A dropout early-warning system for schools: attendance, scores and fees read together, with a plain reason for every flag.</p>

<p align="center"><img src="docs/screenshots/landing.png" alt="Early Bell landing page" width="900"></p>

**Stack:** React 19 (Vite, Tailwind 4), FastAPI, Supabase (PostgreSQL, Auth, Row Level Security). Formerly *Ustaad's Eye*.

## Screenshots

| Register a school | Sign in |
|---|---|
| <img src="docs/screenshots/signup.png" alt="Register your school form" width="440"> | <img src="docs/screenshots/login.png" alt="Sign in page" width="440"> |

<details>
<summary>Full landing page</summary>
<img src="docs/screenshots/landing-full.png" alt="Full landing page" width="900">
</details>

## Modules

| Module | State |
|--------|-------|
| 1. Foundation and authentication (admin and teacher roles, school sign-up) | Done |
| 2. Student and class management | Done |
| 3. Academic data: attendance, scores, fees, CSV and Excel import | Done |
| 4. Risk prediction (transparent baseline with reasons; no accuracy claim) | Done |
| 5. Dashboards (live counts and high-risk list) | Done |
| 6. Interventions (queue from real at-risk students; case status saved for the whole school) | Done |
| 7. Reports (class overview, student support, fee collection; CSV export) | Done |

See [docs/PLAN.md](docs/PLAN.md) for the full design and roadmap.

## What works today

- **Accounts:** register a new school (its first admin), sign in and out, forgot password, forced password change after an invite. Two roles, **administrator** and **teacher**, enforced in the database (RLS), the API and the page routes.
- **Teachers and classes:** admins create, deactivate and reset teacher accounts; create classes, assign teachers and view rosters.
- **Students:** add, edit, search, filter, change enrollment status, and bulk import from CSV or Excel (1,000+ rows, with progress).
- **Attendance:** one-tap present, absent, late or excused per student; correct a saved day; import a day from a file. Late counts as present; excused days leave the percentage alone.
- **Scores:** single entry, whole-class entry and file import, with per-student averages.
- **Fees:** generate a month for a class, record partial or full payments; paid, pending and overdue are worked out from amounts and due dates.
- **Imports:** missing columns are named before upload, common header spellings are accepted (`roll`, `dob`, `class`...), dates may be day-first, and every failed row says why.
- **Risk:** a transparent baseline scores attendance, academic and fee signals and explains each flag in plain words. Students with too little data are marked provisional, never quietly low.
- **Dashboard and interventions:** live student, class and risk counts; a follow-up queue of high and medium risk students with reasons, a guardian message draft, and statuses every staff member sees.
- **Reports:** class overview, student support list and monthly fee collection built from real records, with CSV export.
- Teachers see only their assigned classes. Responsive layout, keyboard and screen-reader friendly.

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

Open http://localhost:5173 and sign in as the administrator (or register a school when `ALLOW_SCHOOL_SIGNUP=true`). If `.env.local` is missing or incomplete, the app shows a "Setup needed" page listing what to fill in.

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
