-- =============================================================================
-- Module 3: Academic Data Management
--   * attendance_records  (one row per student per day)
--   * academic_records    (quiz / test scores)
--   * fee_records         (one row per student per month)
--   * fee_records_current (view: fee status is correct for TODAY, not stale)
--
-- Teachers can read and write records for students in their assigned classes.
-- Administrators can do the same school-wide, and are the only ones who can delete.
-- Every write must be stamped with the caller's own profile id.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- attendance_records
-- -----------------------------------------------------------------------------
create table public.attendance_records (
  id              uuid primary key default gen_random_uuid(),
  student_id      uuid not null references public.students (id) on delete cascade,
  attendance_date date not null
                  constraint attendance_date_reasonable check (
                    attendance_date between date '2000-01-01' and current_date
                  ),
  status          text not null
                  constraint attendance_status_valid check (status in ('present', 'absent', 'late', 'excused')),
  remarks         text
                  constraint attendance_remarks_length check (remarks is null or char_length(remarks) <= 500),
  recorded_by     uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint attendance_student_date_key unique (student_id, attendance_date)
);

create index attendance_student_date_idx on public.attendance_records (student_id, attendance_date desc);
create index attendance_date_idx on public.attendance_records (attendance_date);

create trigger attendance_set_updated_at
  before update on public.attendance_records
  for each row execute function app.set_updated_at();

-- -----------------------------------------------------------------------------
-- academic_records
-- -----------------------------------------------------------------------------
create table public.academic_records (
  id              uuid primary key default gen_random_uuid(),
  student_id      uuid not null references public.students (id) on delete cascade,
  subject         text not null
                  constraint academic_subject_length check (char_length(btrim(subject)) between 1 and 80),
  assessment_type text not null
                  constraint academic_type_valid check (assessment_type in ('quiz', 'test')),
  title           text not null
                  constraint academic_title_length check (char_length(btrim(title)) between 1 and 120),
  score           numeric(6,2) not null
                  constraint academic_score_range check (score >= 0),
  max_score       numeric(6,2) not null
                  constraint academic_max_score_positive check (max_score > 0),
  constraint academic_score_not_above_max check (score <= max_score),
  assessed_on     date not null
                  constraint academic_date_reasonable check (
                    assessed_on between date '2000-01-01' and current_date
                  ),
  recorded_by     uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index academic_student_date_idx on public.academic_records (student_id, assessed_on desc);
create index academic_subject_idx on public.academic_records (subject);

create trigger academic_set_updated_at
  before update on public.academic_records
  for each row execute function app.set_updated_at();

-- -----------------------------------------------------------------------------
-- fee_records
-- -----------------------------------------------------------------------------
create table public.fee_records (
  id              uuid primary key default gen_random_uuid(),
  student_id      uuid not null references public.students (id) on delete cascade,
  fee_month       date not null,
  amount_due      numeric(10,2) not null
                  constraint fee_amount_due_range check (amount_due >= 0),
  amount_paid     numeric(10,2) not null default 0
                  constraint fee_amount_paid_range check (amount_paid >= 0),
  constraint fee_paid_not_above_due check (amount_paid <= amount_due),
  due_date        date not null,
  status          text not null default 'pending'
                  constraint fee_status_valid check (status in ('paid', 'pending', 'overdue')),
  paid_on         date,
  recorded_by     uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint fee_student_month_key unique (student_id, fee_month),
  constraint fee_month_is_first_day check (fee_month = date_trunc('month', fee_month)::date)
);

create index fee_student_month_idx on public.fee_records (student_id, fee_month desc);
create index fee_status_idx on public.fee_records (status);

create trigger fee_set_updated_at
  before update on public.fee_records
  for each row execute function app.set_updated_at();

-- Normalise fees and keep the stored status consistent at the moment of writing.
-- Reads use fee_records_current below, so a record becoming overdue with time
-- does not depend on a job having run.
create or replace function app.normalise_fee()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.fee_month := date_trunc('month', new.fee_month)::date;

  if new.amount_paid >= new.amount_due then
    new.status := 'paid';
    new.paid_on := coalesce(new.paid_on, current_date);
  else
    new.status := case when new.due_date < current_date then 'overdue' else 'pending' end;
    new.paid_on := null;
  end if;
  return new;
end;
$$;

create trigger fee_records_normalise
  before insert or update on public.fee_records
  for each row execute function app.normalise_fee();

-- Status as it is today. security_invoker means the caller's RLS on fee_records applies.
create view public.fee_records_current
with (security_invoker = true)
as
select
  fr.id,
  fr.student_id,
  fr.fee_month,
  fr.amount_due,
  fr.amount_paid,
  (fr.amount_due - fr.amount_paid) as balance,
  fr.due_date,
  case
    when fr.amount_paid >= fr.amount_due then 'paid'
    when fr.due_date < current_date then 'overdue'
    else 'pending'
  end as status,
  case when fr.amount_paid >= fr.amount_due then fr.paid_on end as paid_on,
  fr.recorded_by,
  fr.created_at,
  fr.updated_at
from public.fee_records fr;

comment on view public.fee_records_current is 'Fee records with status evaluated for today. Read from this view; write to fee_records.';

-- -----------------------------------------------------------------------------
-- Cross-school integrity for the service role (bypasses RLS).
-- -----------------------------------------------------------------------------
create or replace function app.check_record_student()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  student_school uuid;
declare
  recorder_school uuid;
declare
begin
  select s.school_id into student_school from public.students s where s.id = new.student_id;
  if student_school is null then
    raise exception 'Student does not exist' using errcode = '23503';
  end if;
  if new.recorded_by is not null then
    select p.school_id into recorder_school from public.profiles p where p.id = new.recorded_by;
    if recorder_school is null or recorder_school <> student_school then
      raise exception 'The recorder must belong to the same school as the student'
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

create trigger attendance_check_student
  before insert or update on public.attendance_records
  for each row execute function app.check_record_student();

create trigger academic_check_student
  before insert or update on public.academic_records
  for each row execute function app.check_record_student();

create trigger fee_check_student
  before insert or update on public.fee_records
  for each row execute function app.check_record_student();

-- -----------------------------------------------------------------------------
-- Privileges
-- -----------------------------------------------------------------------------
revoke all on table public.attendance_records from anon, authenticated;
revoke all on table public.academic_records   from anon, authenticated;
revoke all on table public.fee_records        from anon, authenticated;

grant select, insert, update, delete on public.attendance_records to authenticated;
grant select, insert, update, delete on public.academic_records   to authenticated;
grant select, insert, update, delete on public.fee_records        to authenticated;

grant select, insert, update, delete on public.attendance_records to service_role;
grant select, insert, update, delete on public.academic_records   to service_role;
grant select, insert, update, delete on public.fee_records        to service_role;
grant select on public.fee_records_current to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Row Level Security
--
-- INSERT/UPDATE require: the caller may access the student, and the record is
-- stamped with their own id. DELETE is administrator-only.
-- -----------------------------------------------------------------------------
alter table public.attendance_records enable row level security;
alter table public.academic_records   enable row level security;
alter table public.fee_records        enable row level security;

create policy attendance_select on public.attendance_records for select to authenticated
  using ((select app.can_access_student(student_id)));
create policy attendance_insert on public.attendance_records for insert to authenticated
  with check ((select app.can_access_student(student_id)) and recorded_by = (select auth.uid()));
create policy attendance_update on public.attendance_records for update to authenticated
  using ((select app.can_access_student(student_id)))
  with check ((select app.can_access_student(student_id)) and recorded_by = (select auth.uid()));
create policy attendance_delete_admin on public.attendance_records for delete to authenticated
  using (
    (select app.is_admin())
    and exists (select 1 from public.students s where s.id = student_id)
  );

create policy academic_select on public.academic_records for select to authenticated
  using ((select app.can_access_student(student_id)));
create policy academic_insert on public.academic_records for insert to authenticated
  with check ((select app.can_access_student(student_id)) and recorded_by = (select auth.uid()));
create policy academic_update on public.academic_records for update to authenticated
  using ((select app.can_access_student(student_id)))
  with check ((select app.can_access_student(student_id)) and recorded_by = (select auth.uid()));
create policy academic_delete_admin on public.academic_records for delete to authenticated
  using (
    (select app.is_admin())
    and exists (select 1 from public.students s where s.id = student_id)
  );

create policy fee_select on public.fee_records for select to authenticated
  using ((select app.can_access_student(student_id)));
create policy fee_insert on public.fee_records for insert to authenticated
  with check ((select app.can_access_student(student_id)) and recorded_by = (select auth.uid()));
create policy fee_update on public.fee_records for update to authenticated
  using ((select app.can_access_student(student_id)))
  with check ((select app.can_access_student(student_id)) and recorded_by = (select auth.uid()));
create policy fee_delete_admin on public.fee_records for delete to authenticated
  using (
    (select app.is_admin())
    and exists (select 1 from public.students s where s.id = student_id)
  );

-- Helper for tests and backend summaries: percentage with late = present,
-- excused excluded. Returns null when no countable day exists.
create or replace function app.attendance_percentage(present_count int, late_count int, absent_count int)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
    when coalesce(present_count, 0) + coalesce(late_count, 0) + coalesce(absent_count, 0) = 0 then null
    else round(
      100.0 * (coalesce(present_count, 0) + coalesce(late_count, 0))
      / (coalesce(present_count, 0) + coalesce(late_count, 0) + coalesce(absent_count, 0)),
      1
    )
  end
$$;

revoke all on function app.attendance_percentage(int, int, int) from public;
grant execute on function app.attendance_percentage(int, int, int) to authenticated, service_role;
