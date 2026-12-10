-- =============================================================================
-- Module 4: AI Dropout Risk Prediction
--   * ml_models: model registry, with guards against synthetic/active misuse
--   * risk_predictions: append-only predictions from a known model
--   * latest_risk_predictions + student_risk_overview views
--
-- Only the backend (service_role) writes model rows and predictions. Users can
-- read predictions for students they are allowed to see.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Model registry
-- -----------------------------------------------------------------------------
create table public.ml_models (
  id             uuid primary key default gen_random_uuid(),
  school_id      uuid references public.schools (id) on delete cascade,
  version        text not null
                 constraint ml_models_version_length check (char_length(version) between 1 and 120),
  model_type     text not null
                 constraint ml_models_type_valid check (model_type in ('baseline_rules', 'sklearn')),
  trained_on     text not null
                 constraint ml_models_trained_on_valid check (trained_on in ('none', 'real', 'synthetic')),
  n_train        integer not null default 0
                 constraint ml_models_n_train_nonnegative check (n_train >= 0),
  n_positive     integer not null default 0
                 constraint ml_models_n_positive_nonnegative check (n_positive >= 0),
  constraint ml_models_positive_within_train check (n_positive <= n_train),
  metrics        jsonb,
  config         jsonb not null default '{}'::jsonb,
  is_active      boolean not null default false,
  trained_at     timestamptz,
  artifact_path  text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint ml_models_baseline_honest check (
    model_type <> 'baseline_rules'
    or (trained_on = 'none' and metrics is null and artifact_path is null)
  ),
  constraint ml_models_sklearn_honest check (
    model_type <> 'sklearn'
    or (trained_on in ('real', 'synthetic') and metrics is not null)
  ),
  constraint ml_models_only_real_active check (
    not is_active or model_type = 'baseline_rules' or trained_on = 'real'
  )
);

comment on table public.ml_models is 'Registry of risk engines. Baseline rows have no accuracy metrics. Synthetic sklearn rows can never be active.';

create unique index ml_models_version_unique_idx
  on public.ml_models (
    coalesce(school_id, '00000000-0000-0000-0000-000000000000'::uuid),
    version
  );

-- One active model per school, and one active global model.
create unique index ml_models_one_active_school_idx
  on public.ml_models (school_id)
  where is_active and school_id is not null;

create unique index ml_models_one_active_global_idx
  on public.ml_models ((school_id is null))
  where is_active and school_id is null;

create trigger ml_models_set_updated_at
  before update on public.ml_models
  for each row execute function app.set_updated_at();

-- -----------------------------------------------------------------------------
-- Predictions (append-only through the API)
-- -----------------------------------------------------------------------------
create table public.risk_predictions (
  id                uuid primary key default gen_random_uuid(),
  student_id        uuid not null references public.students (id) on delete cascade,
  model_id          uuid not null references public.ml_models (id) on delete restrict,
  as_of_date        date not null
                    constraint risk_as_of_reasonable check (
                      as_of_date between date '2000-01-01' and current_date
                    ),
  risk_level        text not null
                    constraint risk_level_valid check (risk_level in ('low', 'medium', 'high')),
  risk_score        numeric(5,4) not null
                    constraint risk_score_range check (risk_score between 0 and 1),
  data_sufficiency  text not null
                    constraint risk_sufficiency_valid check (data_sufficiency in ('ok', 'limited')),
  features          jsonb not null,
  explanation       jsonb not null,
  created_by        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index risk_predictions_student_latest_idx
  on public.risk_predictions (student_id, created_at desc, id desc);
create index risk_predictions_level_idx on public.risk_predictions (risk_level, created_at desc);
create index risk_predictions_model_idx on public.risk_predictions (model_id);

create trigger risk_predictions_set_updated_at
  before update on public.risk_predictions
  for each row execute function app.set_updated_at();

-- -----------------------------------------------------------------------------
-- Latest prediction per student. security_invoker means risk_predictions RLS
-- and the caller's app.can_access_student() rule still apply.
-- -----------------------------------------------------------------------------
create view public.latest_risk_predictions
with (security_invoker = true)
as
select distinct on (student_id)
  id,
  student_id,
  model_id,
  as_of_date,
  risk_level,
  risk_score,
  data_sufficiency,
  features,
  explanation,
  created_by,
  created_at,
  updated_at
from public.risk_predictions
order by student_id, created_at desc, id desc;

comment on view public.latest_risk_predictions is 'One latest risk prediction per student.';

-- A convenient read model for the risk list page: student details plus latest
-- prediction and model metadata. All source tables keep their own RLS.
create view public.student_risk_overview
with (security_invoker = true)
as
select
  s.id as student_id,
  s.school_id,
  s.full_name,
  s.gender,
  s.roll_number,
  s.status as student_status,
  s.class_id,
  c.name as class_name,
  c.section as class_section,
  c.academic_year,
  case
    when c.id is null then null
    when c.section is null then c.name
    else c.name || ' / ' || c.section
  end as class_label,
  lr.id as prediction_id,
  lr.as_of_date,
  lr.risk_level,
  lr.risk_score,
  lr.data_sufficiency,
  lr.features,
  lr.explanation,
  lr.created_at as predicted_at,
  m.id as model_id,
  m.version as model_version,
  m.model_type,
  m.trained_on,
  m.metrics as model_metrics,
  m.config as model_config
from public.students s
left join public.classes c on c.id = s.class_id
left join public.latest_risk_predictions lr on lr.student_id = s.id
left join public.ml_models m on m.id = lr.model_id;

comment on view public.student_risk_overview is 'Students left-joined to their latest risk prediction and its model metadata.';

-- -----------------------------------------------------------------------------
-- Privileges
-- -----------------------------------------------------------------------------
revoke all on table public.ml_models from anon, authenticated;
revoke all on table public.risk_predictions from anon, authenticated;
revoke all on table public.latest_risk_predictions from anon, authenticated;
revoke all on table public.student_risk_overview from anon, authenticated;

grant select on public.ml_models to authenticated;
grant select on public.risk_predictions to authenticated;
grant select on public.latest_risk_predictions to authenticated;
grant select on public.student_risk_overview to authenticated;

grant select, insert, update, delete on public.ml_models to service_role;
grant select, insert, update, delete on public.risk_predictions to service_role;
grant select on public.latest_risk_predictions to service_role;
grant select on public.student_risk_overview to service_role;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.ml_models enable row level security;
alter table public.risk_predictions enable row level security;

create policy ml_models_select
  on public.ml_models for select to authenticated
  using (
    school_id is null
    or school_id = (select app.user_school_id())
  );

create policy risk_predictions_select
  on public.risk_predictions for select to authenticated
  using ((select app.can_access_student(student_id)));

-- No INSERT/UPDATE/DELETE policies for authenticated users. Only the backend
-- service role can write predictions, and it has already checked access.

-- -----------------------------------------------------------------------------
-- Baseline model registration.
-- IMPORTANT: metrics are NULL because this is not a trained model.
-- Keep the version and config aligned with ml/ustaad_ml/baseline.py.
-- -----------------------------------------------------------------------------
insert into public.ml_models (
  id,
  school_id,
  version,
  model_type,
  trained_on,
  n_train,
  n_positive,
  metrics,
  config,
  is_active,
  trained_at,
  artifact_path
) values (
  'b0000000-0000-4000-8000-000000000001',
  null,
  'baseline-2026-12-09-v1',
  'baseline_rules',
  'none',
  0,
  0,
  null,
  jsonb_build_object(
    'description', 'Deterministic early-warning heuristic. Weights and thresholds are expert-judgement starting points, not values learned from student outcomes.',
    'weights', jsonb_build_object('attendance', 0.4, 'academic', 0.4, 'fees', 0.2),
    'level_thresholds', jsonb_build_object('medium', 0.35, 'high', 0.65),
    'limitations', jsonb_build_array(
      'The weights have not been learned or validated against real dropout outcomes.',
      'Missing records are not evidence of low risk; they make the result provisional.',
      'Scores support human review. They must not be used as the sole reason for action.'
    )
  ),
  true,
  now(),
  null
)
on conflict do nothing;
