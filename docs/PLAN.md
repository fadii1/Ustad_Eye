# Ustaad's Eye: AI-Based Dropout Risk Early Warning System

Planning document (Module 0). Nothing here is implemented yet. Each module below ships with its own migration, backend code, frontend pages, tests and a "how to test" section, and waits for approval before the next one starts.

---

## 1. Key design decisions

| # | Decision | Reason |
|---|----------|--------|
| D1 | The React app talks to **FastAPI only** for data. It uses the Supabase JS client **only for login, logout and token refresh**, with the public anon key. | One place for validation, business rules and risk logic. |
| D2 | FastAPI queries Postgres **with the caller's JWT** (user-scoped client), so **RLS is enforced by the database**. Role checks in FastAPI are a second layer. | A bug in an endpoint cannot leak another teacher's students. |
| D3 | The **service role key exists only in backend env**. It is used in one isolated module for: creating teacher accounts, writing risk predictions, scheduled jobs. | Required by the brief, and limits blast radius. |
| D4 | A user's **role comes from `profiles.role`**, never from `user_metadata` (users can edit that). Public sign-up is disabled. | Prevents privilege escalation. |
| D5 | Risk engine has two interchangeable implementations behind one interface: `baseline_rules` (default) and `sklearn` (only active when a validated model exists). | No fake accuracy. The UI always shows which engine produced a result. |
| D6 | Demo data lives in a school flagged `is_demo = true`. The UI shows a permanent "DEMO DATA" banner for that school. | Demo and real data cannot be confused. |
| D7 | Schema is applied with the **Supabase CLI** (`supabase/migrations`). Each module adds its own migration. | Idiomatic, reproducible, gives a local DB for integration tests and pgTAP RLS tests. |

---

## 2. System architecture

```mermaid
flowchart LR
  subgraph Browser
    FE["React SPA<br/>Vite, Tailwind, Recharts"]
  end
  subgraph Supabase
    AUTH["Supabase Auth"]
    PG[("PostgreSQL + RLS")]
  end
  subgraph Server
    API["FastAPI<br/>REST /api/v1"]
    ML["ustaad_ml package<br/>baseline + scikit-learn"]
  end
  FE -- "login / refresh (anon key)" --> AUTH
  FE -- "REST + Bearer JWT" --> API
  API -- "verify JWT" --> AUTH
  API -- "user-scoped queries (RLS enforced)" --> PG
  API -- "service role: admin ops, write predictions" --> PG
  API --> ML
```

### Request flow
1. Browser signs in through Supabase Auth and receives an access token (JWT).
2. Browser calls `https://api/.../api/v1/...` with `Authorization: Bearer <jwt>`.
3. FastAPI verifies signature and expiry (JWKS, with HS256 secret fallback for legacy projects), then loads the caller's `profiles` row (role, school, `is_active`).
4. A route dependency (`require_role("admin")`, `require_role("admin","teacher")`) authorizes the call.
5. Data access uses a PostgREST client carrying the caller's JWT, so RLS filters rows.
6. Privileged operations go through `db/admin_client.py` (service role), called only from specific services after authorization.

### Layering (backend)
`endpoint (HTTP, auth) -> service (business rules) -> repository/db client (queries)`, with Pydantic schemas at the boundary. ML code is a separate package and has no knowledge of FastAPI or Supabase.

### Alternatives considered
- Frontend queries Supabase directly: less code, but validation and risk logic would be split between client and database. Rejected.
- Backend uses only the service role: simplest, but every endpoint becomes a possible data leak. Rejected.
- Direct SQLAlchemy connection with `SET LOCAL role` and JWT claims: also enforces RLS and allows richer SQL. Kept as a fallback if PostgREST limits us on aggregates (dashboard aggregates use SQL views with `security_invoker`).

---

## 3. Database design

All primary keys are `uuid default gen_random_uuid()`. Every table has `created_at` and `updated_at timestamptz` with a shared `set_updated_at()` trigger. Enumerations use `text` + `CHECK` (easier to evolve than native enums).

```mermaid
erDiagram
  schools ||--o{ profiles : employs
  schools ||--o{ classes : has
  schools ||--o{ students : enrolls
  classes ||--o{ class_teachers : assigned
  profiles ||--o{ class_teachers : teaches
  classes ||--o{ students : contains
  students ||--o{ attendance_records : has
  students ||--o{ academic_records : has
  students ||--o{ fee_records : has
  students ||--o{ risk_predictions : scored
  ml_models ||--o{ risk_predictions : produced
  students ||--o{ interventions : receives
  risk_predictions ||--o{ interventions : triggers
  interventions ||--o{ intervention_events : logs
```

### Tables

**schools**: `name`, `code` (unique), `is_demo bool default false`.

**profiles**: `id` (PK, FK `auth.users` on delete cascade), `school_id` FK, `role` CHECK in (`admin`,`teacher`), `full_name`, `email`, `phone`, `is_active bool default true`.

**classes**: `school_id` FK, `name` (e.g. "Grade 8"), `section`, `academic_year`. UNIQUE (`school_id`,`academic_year`,`name`,`section`).

**class_teachers** (join table, added to your list because teachers and classes are many-to-many): `class_id` FK, `teacher_id` FK profiles. PK (`class_id`,`teacher_id`).

**students**: `school_id` FK, `class_id` FK (nullable = unassigned), `roll_number`, `full_name`, `gender`, `date_of_birth`, `guardian_name`, `guardian_phone`, `guardian_email`, `enrollment_date`, `status` CHECK in (`active`,`dropped_out`,`transferred`,`graduated`), `status_changed_on date`. UNIQUE (`school_id`,`roll_number`). `status`/`status_changed_on` also provide the real outcome label used later to train a model.

**attendance_records**: `student_id` FK, `attendance_date date`, `status` CHECK in (`present`,`absent`,`late`,`excused`), `remarks`, `recorded_by` FK profiles. UNIQUE (`student_id`,`attendance_date`). Attendance percentage is computed from these rows (late counts as present, excused is excluded from the denominator; the rule will be documented in code).

**academic_records**: `student_id` FK, `subject`, `assessment_type` CHECK in (`quiz`,`test`), `title`, `score numeric(6,2) >= 0`, `max_score numeric(6,2) > 0`, CHECK `score <= max_score`, `assessed_on date`, `recorded_by` FK.

**fee_records**: `student_id` FK, `fee_month date` (first day of month), `amount_due numeric(10,2) >= 0`, `amount_paid numeric(10,2) >= 0 default 0`, `due_date`, `status` CHECK in (`paid`,`pending`,`overdue`), `paid_on date`, `recorded_by` FK. UNIQUE (`student_id`,`fee_month`). A scheduled job moves `pending` to `overdue` after `due_date`.

**ml_models** (metadata only, added so predictions are traceable): `version`, `model_type` CHECK in (`baseline_rules`,`sklearn`), `trained_on` CHECK in (`none`,`real`,`synthetic`), `n_train`, `n_positive`, `metrics jsonb` (null for baseline), `is_active`, `trained_at`, `artifact_path`. The baseline is registered as a row with `trained_on = 'none'` and no metrics.

**risk_predictions** (append-only, so trends are available): `student_id` FK, `model_id` FK, `as_of_date`, `risk_level` CHECK in (`low`,`medium`,`high`), `risk_score numeric(5,4)` between 0 and 1, `data_sufficiency` CHECK in (`ok`,`limited`), `features jsonb` (inputs used), `explanation jsonb` (factors). Index (`student_id`, `created_at desc`). A view `latest_risk_predictions` returns one row per student.

**interventions**: `student_id` FK, `risk_prediction_id` FK, `kind` CHECK in (`counselor_alert`,`parent_notification`,`follow_up_note`), `status`, `reason text`, `message_draft text`, `message_final text`, `channel` default `in_app_simulated`, `created_by` (null when system-generated), `reviewed_by`, `sent_at`, `resolved_at`, `resolution_notes`.
- Status per kind (CHECK): alert = `open|acknowledged|resolved|dismissed`; parent notification = `draft|sent|dismissed`.
- Partial UNIQUE index: one open or acknowledged `counselor_alert` per student, so repeated recalculations do not create duplicates.

**intervention_events** (append-only history): `intervention_id` FK, `event_type`, `actor_id`, `note`, `created_at`.

### Row Level Security

Helper functions live in a non-exposed `app` schema, are `SECURITY DEFINER` with a fixed `search_path` (this avoids recursive RLS): `app.current_role()`, `app.current_school_id()`, `app.is_admin()`, `app.teaches_class(class_id)`, `app.can_access_student(student_id)`.

| Table | Administrator (own school only) | Teacher |
|-------|-------------------------------|---------|
| schools | read, update | read own school |
| profiles | read all in school. Writes only via backend service role | read self |
| classes, class_teachers | full access | read assigned |
| students | full access | read students in assigned classes (no add or edit) |
| attendance_records, academic_records | full access | read, insert, update for assigned students. No delete |
| fee_records | full access | read, insert, update for assigned students. No delete |
| risk_predictions | read all in school | read assigned. Inserts only via service role |
| interventions, intervention_events | full access | read, create, update for assigned students |
| ml_models | read | read. Writes only via service role |

Assumption: administrators may also edit attendance, scores and fees for corrections. Tell me if you want them read-only.

All RLS is covered by pgTAP tests (`supabase test db`): teacher A cannot see teacher B's students, a teacher cannot change `role` or `school_id`, a user from another school sees nothing.

---

## 4. Project folder structure

```
Ustad_Eye/
├── README.md
├── .gitignore
├── .github/workflows/ci.yml            # backend, ml, frontend tests + lint
├── docs/                               # PLAN.md, API notes, ML model card template
├── supabase/
│   ├── config.toml
│   ├── migrations/                     # one or more SQL files per module
│   ├── seed.sql                        # DEMO school only (is_demo = true)
│   └── tests/                          # pgTAP RLS tests
├── backend/
│   ├── app/
│   │   ├── main.py                     # FastAPI app, CORS, error handlers
│   │   ├── core/                       # config.py, security.py (JWT), logging.py, errors.py
│   │   ├── db/                         # user_client.py, admin_client.py (service role)
│   │   ├── api/
│   │   │   ├── deps.py                 # current_user, require_role, pagination
│   │   │   └── v1/ {router.py, endpoints/*.py}
│   │   ├── schemas/                    # Pydantic request/response models
│   │   ├── services/                   # business logic per module
│   │   └── jobs/                       # recalculate_risk.py, mark_overdue_fees.py
│   ├── scripts/                        # create_first_admin.py
│   ├── tests/ {unit/, integration/}
│   ├── requirements.txt                # includes "-e ../ml"
│   ├── requirements-dev.txt
│   └── .env.example
├── ml/
│   ├── pyproject.toml
│   ├── ustaad_ml/
│   │   ├── features.py                 # attendance/academic/fee features (shared by train + serve)
│   │   ├── baseline.py                 # rule-based engine + config
│   │   ├── trained.py                  # loads a sklearn model + model card
│   │   ├── explain.py                  # plain-language factor generation
│   │   ├── engine.py                   # RiskEngine interface + engine selection
│   │   ├── train.py, evaluate.py       # training CLI with data-sufficiency gates
│   │   └── synthetic.py                # demo/synthetic generator (labeled as such)
│   ├── tests/
│   └── artifacts/                      # model files + model_card.json (gitignored)
└── frontend/
    ├── package.json, vite.config.js, tailwind.config.js, postcss.config.js, index.html
    ├── .env.example                    # VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_API_BASE_URL
    └── src/
        ├── main.jsx, App.jsx
        ├── lib/                        # supabaseClient.js, apiClient.js
        ├── context/AuthContext.jsx
        ├── routes/                     # ProtectedRoute.jsx, RoleRoute.jsx
        ├── layouts/                    # AppLayout.jsx (sidebar, header, demo banner)
        ├── components/ {ui/, charts/, students/, risk/, interventions/}
        ├── hooks/                      # data hooks built on TanStack Query
        ├── pages/                      # the 11 required pages
        └── tests/
```

Frontend libraries: React 18, Vite, React Router, TanStack Query (loading/error states), react-hook-form + zod (form validation), Recharts, Vitest + React Testing Library.

---

## 5. API design

Base path `/api/v1`. All endpoints require `Authorization: Bearer <jwt>` except `/health`. Swagger UI at `/docs`. Lists support `page`, `page_size`, `sort`, and filters. Errors use one shape: `{"error": {"code", "message", "details"}}`.

Login and logout are handled by Supabase Auth in the browser. FastAPI never sees passwords.

| Area | Endpoint | Roles |
|------|----------|-------|
| Health | `GET /health` | public |
| Auth | `GET /auth/me` (profile, role, school, `is_demo`) | any |
| Teachers | `GET /teachers`, `POST /teachers`, `GET/PATCH /teachers/{id}`, `PUT /teachers/{id}/classes`, `POST /teachers/{id}/password-reset` | admin |
| Classes | `GET /classes`, `POST /classes`, `GET/PATCH/DELETE /classes/{id}`, `PUT /classes/{id}/teachers`, `GET /classes/{id}/students` | admin; teacher read assigned |
| Students | `GET /students` (search, class, status, risk level), `POST /students`, `GET /students/{id}`, `PATCH /students/{id}`, `PATCH /students/{id}/class`, `PATCH /students/{id}/status`, `GET /students/{id}/overview` | admin write; teacher read assigned |
| Attendance | `GET /attendance?class_id&date`, `PUT /attendance/bulk`, `PATCH /attendance/{id}`, `GET /students/{id}/attendance?from&to` | admin, teacher |
| Academic | `GET /academic-records`, `POST /academic-records`, `POST /academic-records/bulk`, `PATCH /academic-records/{id}`, `DELETE /academic-records/{id}` (admin), `GET /students/{id}/academic-records` | admin, teacher |
| Fees | `GET /fees`, `POST /fees`, `POST /fees/bulk` (generate a month for a class), `PATCH /fees/{id}`, `GET /students/{id}/fees` | admin, teacher |
| Risk | `GET /risk/students`, `GET /risk/students/{id}` (latest + history), `POST /risk/students/{id}/recalculate`, `POST /risk/recalculate` (admin, batch), `GET /risk/model` (engine, version, trained_on, metrics or null) | admin, teacher (scoped) |
| Dashboard | `GET /dashboard/summary`, `/dashboard/attendance-trend`, `/dashboard/academic-trend`, `/dashboard/fees`, `/dashboard/attention` | admin = school-wide, teacher = assigned classes |
| Interventions | `GET /interventions`, `GET /interventions/{id}`, `POST /interventions` (follow-up note), `PATCH /interventions/{id}/message`, `POST /interventions/{id}/send` (simulated), `POST /interventions/{id}/acknowledge`, `/resolve`, `/dismiss` | admin, teacher (scoped) |
| Reports | `GET /reports/{type}?format=json` or `format=csv`, where `type` is `risk-summary`, `attendance`, `academic` or `fees` | admin (teacher: own classes) |

---

## 6. Risk prediction design

One interface, `RiskEngine.predict(features) -> RiskResult`, with two implementations.

**Features** (computed as of a date, from historical rows only):
- Attendance: percentage over the last 15 days, change versus the previous 15 days, longest absence streak.
- Academic: mean percentage over last 60 days, trend slope, number of scores below 40%.
- Fees: overdue count in last 6 months, consecutive unpaid months, outstanding balance ratio.

**Engine 1: `baseline_rules` (default).** A transparent, weighted point system with documented thresholds (Low / Medium / High) and a rule that any single severe signal raises the level to at least Medium. The weights are expert-judgement heuristics, not learned from data, and should be reviewed with a school counselor. The UI labels it "Rule-based baseline, not a trained model" and shows no accuracy figure.

**Engine 2: `sklearn` (activates only when valid).** Candidates: logistic regression and gradient boosting, selected by cross-validation, with calibrated probabilities. Training uses real outcomes (`students.status = dropped_out` within a defined window after a snapshot date) and a time-based split to avoid leakage. `train.py` refuses to produce an active model unless minimum thresholds are met (default 300 labeled students and 30 dropouts, configurable). Metrics (precision, recall, ROC-AUC, PR-AUC on held-out data) are written to `ml_models.metrics` and the UI shows only what is stored there.

**Synthetic data caveat.** A model trained on generated data only learns the generator's rules. It can prove the pipeline works but says nothing about real predictive power, so it is stored with `trained_on = 'synthetic'`, is never made active for a real school, and is labeled "pipeline test only" if displayed.

**Explanations.** Every prediction stores a list of factors in plain language, for example "Attendance fell from 91% to 68% in the last 6 weeks", with indicator, severity and evidence values. Sparse data sets `data_sufficiency = limited` and the UI shows which indicator is missing instead of defaulting to Low risk.

**When it runs.** After attendance, score or fee saves for the affected students (background task), on demand, and nightly through `app/jobs/recalculate_risk.py`.

**Intervention trigger.** When a student's new prediction is High and no open alert exists, the backend creates a `counselor_alert` with the reason from the explanation and a `parent_notification` in `draft` status. A teacher or administrator edits the draft and presses Send. Sending is simulated in v1 and recorded in `intervention_events`.

---

## 7. Pages and where they ship

| Page | Module |
|------|--------|
| 1. Login | 1 |
| 4. Student Management, 5. Student Profile | 2 |
| 6. Attendance, 7. Academic Records, 8. Fee Management | 3 |
| 9. AI Risk Analysis | 4 |
| 2. Admin Dashboard, 3. Teacher Dashboard | 5 |
| 10. Interventions and Alerts | 6 |
| 11. Reports | 7 |

---

## 8. Testing and tooling

- **Database:** pgTAP tests for constraints and RLS (`supabase test db`).
- **Backend:** pytest. Unit tests for services and schemas. Integration tests with FastAPI `TestClient` against the local Supabase stack.
- **ML:** pytest for feature calculation, baseline thresholds, training gates and leakage checks.
- **Frontend:** Vitest + React Testing Library for protected routes, forms and key components.
- **CI:** GitHub Actions runs all of the above plus linting (ruff, ESLint).
- **Logging:** structured logs with request IDs. Student names, phone numbers and tokens are never logged.

---

## 9. Development roadmap

| Module | Scope |
|--------|-------|
| **1. Foundation and Authentication** | Git repo and folder scaffolding, env files, Supabase CLI setup. Migrations for `schools`, `profiles`, helper functions, RLS. Backend: JWT verification, `/auth/me`, role dependencies, teacher account management, first-admin script. Frontend: Login page, auth context, protected and role routes, app shell. |
| **2. Student Management** | `classes`, `class_teachers`, `students` migrations and RLS. Endpoints, search and filter, class assignment. Student list and profile pages. |
| **3. Academic Data** | `attendance_records`, `academic_records`, `fee_records`. Class roll-call, bulk score entry, fee status updates, history views. |
| **4. AI Risk Prediction** | `ustaad_ml` package, baseline engine, explanations, `ml_models`, `risk_predictions`, training CLI with gates, demo seed. Risk Analysis page. |
| **5. Dashboards** | Views and aggregate endpoints, Admin and Teacher dashboards with Recharts. |
| **6. Intervention System** | `interventions`, `intervention_events`, alert generation, parent message draft and review flow, history. |
| **7. Reports and Hardening** | Reports and CSV export, accessibility pass, security review, end-to-end checks, deployment notes. |

---

## 10. Assumptions and open questions

1. **Attendance is stored per day** (present, absent, late, excused) and the percentage is computed. If your school records only monthly percentages, the table changes to period summaries.
2. **Teacher onboarding:** admin creates the account and the teacher receives an invite email (needs Supabase email settings). Alternative: admin sets a temporary password.
3. **One school per deployment** in the UI, although the schema supports several schools.
4. **English UI** for v1.
5. **A Supabase project** is needed from Module 1 onward (the free tier is enough). Local development can use the Supabase CLI with Docker.


---

## 11. Changes made while building Module 1

| Planned | What was built | Why |
|---------|----------------|-----|
| RLS tests in pgTAP via `supabase test db` | RLS tests in pytest (`backend/tests/db`) against an embedded PostgreSQL | No Docker needed, same tests run in CI and on any laptop. |
| Helper functions `app.current_role()` | `app.user_role()`, `app.user_school_id()`, `app.is_admin()` | `current_role` is a reserved SQL word. |
| `endpoint -> service -> repository` | `endpoint -> service -> PostgREST client` (no repository layer) | A repository layer added code without adding value here. |
| `profiles` columns as listed | Added `must_change_password` | Forces a new password after an invite or temporary password. |
| Teacher onboarding: invite email | Both: temporary password (works without email) and invite email (needs SMTP) | Supabase's built-in email only reaches team members, a few per hour. |
| Not planned | Teachers cannot change `is_active`; administrators cannot deactivate themselves (database trigger) | Stops a deactivated user reactivating themselves, and admin lock-out. |
| Not planned | Page beyond the last page returns an empty list, not an error | PostgREST answers such requests with an error that would have broken the UI. Found by a test. |


### Module 2 (Student Management) notes

- Built exactly the planned tables (`classes`, `class_teachers`, `students`) and endpoints, plus `GET /students/{id}/overview`.
- `roll_number` is optional and unique per school when present (a student may not have one yet). The plan listed it as required and unique.
- Teachers have no write access to students at the API, and RLS denies student writes at the database level. Classes and class-teacher assignments are admin-only writes.
- A student's class must be in the same school as the student. A teacher can only be assigned to a class in their school. Both are enforced by database triggers as well as RLS, so backend jobs are protected too.
- Student status changes (`active`, `dropped_out`, `transferred`, `graduated`) record `status_changed_on`. Returning a student to `active` clears it.
- Frontend bug fixed during browser testing: an async class dropdown lost the pre-selected class on the edit form. The field is now controlled so the selection survives options loading.
- Frontend bug fixed during browser testing: after signing out from a deep page, signing in as a different user returned them to the previous user's page. Login now always lands on the signed-in person's own home page, which is safer on shared computers.


### Module 3 (Academic Data) notes

- Attendance is stored daily as planned. Late counts as present; excused days are excluded from the percentage denominator. A day with no countable records reports `null`, not 0%.
- The class roll endpoint uses an upsert on `(student_id, attendance_date)`, so saving a day again corrects records instead of duplicating them. Only active students can be submitted through the roll call.
- Scores store raw score and maximum; percentages and student averages are derived. Both individual and whole-class entry are supported.
- Fee status is derived rather than trusted from user input. The `fee_records_current` security-invoker view evaluates overdue status against the current date, so a scheduled job is not required for accurate reads. A later job may still persist statuses for reporting efficiency.
- Bulk class fee generation skips students who already have that month instead of overwriting payments.
- Teachers may insert/update attendance, academic and fee records for assigned students; administrators have school-wide write access. Delete remains administrator-only.
- Student profiles now show real attendance, academic and fee summaries. Risk remains explicitly unavailable until Module 4.


### Module 4 (AI Risk Prediction) notes

- Built a deterministic rule-based baseline with versioned weights and thresholds. It is registered as `baseline_rules`, `trained_on = none`, with `metrics = null`; the database refuses a baseline that claims metrics.
- Feature calculation is shared by live serving and training snapshots, and ignores rows after `as_of_date` to prevent future-data leakage.
- Missing attendance, academic or fee records set `data_sufficiency = limited`; the UI shows `Not enough data` instead of presenting a limited-data Low result as confident Low Risk.
- Predictions are append-only for users and reference an exact model id. `latest_risk_predictions` preserves history while exposing the current row.
- Synthetic training data is pipeline-test-only. Database constraints prevent a synthetic sklearn model from being active, and the engine loader rejects it for real predictions.
- The optional training pipeline requires 300 labeled snapshots and 30 dropout outcomes by default, uses a chronological holdout and writes held-out metrics to a model card. It never activates the artifact automatically.
- Risk recalculation is available per student, in an RLS-scoped batch, and through `python -m app.jobs.recalculate_risk` for scheduled school-wide processing.
- No intervention alerts are generated yet; that belongs to Module 6 so the prediction and intervention workflows remain separately testable.
