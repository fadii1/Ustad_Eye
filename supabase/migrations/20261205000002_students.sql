-- =============================================================================
-- Module 2: Student Management
--   * classes, class_teachers (many-to-many), students
--   * cross-school integrity checks
--   * RLS: administrators manage their school; teachers read their assigned classes
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Small normalisers. "  B " and "b" must not produce two different classes or
-- two different roll numbers.
-- -----------------------------------------------------------------------------
create or replace function app.null_if_blank(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(btrim(value), '')
$$;

-- -----------------------------------------------------------------------------
-- classes
-- -----------------------------------------------------------------------------
create table public.classes (
  id             uuid primary key default gen_random_uuid(),
  school_id      uuid not null references public.schools (id) on delete restrict,
  name           text not null
                 constraint classes_name_length check (char_length(btrim(name)) between 1 and 80),
  section        text
                 constraint classes_section_length check (section is null or char_length(btrim(section)) between 1 and 20),
  academic_year  text not null
                 constraint classes_year_format check (academic_year ~ '^20[0-9]{2}(-[0-9]{2,4})?$'),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

comment on table public.classes is 'A class or section for one academic year, e.g. Grade 8 / B / 2026-2027.';

create or replace function app.normalise_class()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := btrim(new.name);
  new.section := app.null_if_blank(new.section);
  new.academic_year := btrim(new.academic_year);
  return new;
end;
$$;

create trigger classes_normalise
  before insert or update on public.classes
  for each row execute function app.normalise_class();

create trigger classes_set_updated_at
  before update on public.classes
  for each row execute function app.set_updated_at();

-- Unique per school and year even when the section is empty (Postgres normally
-- treats NULLs as distinct, which would allow duplicates).
create unique index classes_unique_idx
  on public.classes (school_id, academic_year, lower(btrim(name)), lower(btrim(coalesce(section, ''))));

create index classes_school_year_idx on public.classes (school_id, academic_year);

-- -----------------------------------------------------------------------------
-- class_teachers: which teachers teach which classes
-- -----------------------------------------------------------------------------
create table public.class_teachers (
  class_id    uuid not null references public.classes (id) on delete cascade,
  teacher_id  uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (class_id, teacher_id)
);

comment on table public.class_teachers is 'Teacher assignments. A teacher may teach several classes and a class may have several teachers.';

create index class_teachers_teacher_idx on public.class_teachers (teacher_id);

-- -----------------------------------------------------------------------------
-- students
-- -----------------------------------------------------------------------------
create table public.students (
  id                 uuid primary key default gen_random_uuid(),
  school_id          uuid not null references public.schools (id) on delete restrict,
  class_id           uuid references public.classes (id) on delete set null,
  roll_number        text
                     constraint students_roll_length check (roll_number is null or char_length(roll_number) between 1 and 30),
  full_name          text not null
                     constraint students_full_name_length check (char_length(btrim(full_name)) between 2 and 120),
  gender             text not null
                     constraint students_gender_valid check (gender in ('female', 'male', 'other')),
  date_of_birth      date
                     constraint students_dob_reasonable check (
                       date_of_birth is null
                       or date_of_birth between (current_date - interval '100 years')::date
                                           and (current_date - interval '3 years')::date
                     ),
  guardian_name      text not null
                     constraint students_guardian_name_length check (char_length(btrim(guardian_name)) between 2 and 120),
  guardian_phone     text not null
                     constraint students_guardian_phone_format check (guardian_phone ~ '^\+?[0-9 ()-]{7,20}$'),
  guardian_email     text
                     constraint students_guardian_email_format check (
                       guardian_email is null or guardian_email ~ '^[^@\s]+@[^@\s]+$'
                     ),
  enrollment_date    date not null default current_date,
  status             text not null default 'active'
                     constraint students_status_valid check (status in ('active', 'dropped_out', 'transferred', 'graduated')),
  status_changed_on  date,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

comment on table  public.students is 'A student. status = dropped_out is also the real-world outcome used for ML training later.';
comment on column public.students.class_id is 'NULL means the student is not assigned to a class yet.';
comment on column public.students.status_changed_on is 'Date the status last became non-active (dropout/transfer/graduation).';

create trigger students_set_updated_at
  before update on public.students
  for each row execute function app.set_updated_at();

create unique index students_roll_number_unique_idx
  on public.students (school_id, lower(roll_number))
  where roll_number is not null;

create index students_school_status_idx on public.students (school_id, status);
create index students_school_class_idx  on public.students (school_id, class_id);
create index students_school_name_idx   on public.students (school_id, lower(full_name));

-- -----------------------------------------------------------------------------
-- Cross-school integrity.
-- RLS protects reads and writes through the API, but these triggers also protect
-- the service role (backend jobs, imports): a student or teacher must belong to
-- the same school as the class.
-- -----------------------------------------------------------------------------
create or replace function app.check_student_class()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  class_school uuid;
declare
begin
  new.roll_number := app.null_if_blank(new.roll_number);
  new.full_name := btrim(new.full_name);
  new.guardian_name := btrim(new.guardian_name);
  new.guardian_phone := btrim(new.guardian_phone);

  if new.class_id is not null then
    select c.school_id into class_school
    from public.classes c where c.id = new.class_id;
    if class_school is null then
      raise exception 'Class does not exist' using errcode = '23503';
    end if;
    if class_school <> new.school_id then
      raise exception 'A student can only be assigned to a class in their own school'
        using errcode = '23514';
    end if;
  end if;
  if new.enrollment_date is null then
    new.enrollment_date := current_date;
  end if;

  if new.status = 'active' then
    new.status_changed_on := null;
  elsif tg_op = 'INSERT' then
    new.status_changed_on := coalesce(new.status_changed_on, current_date);
  elsif new.status is distinct from old.status then
    new.status_changed_on := coalesce(new.status_changed_on, current_date);
  end if;

  return new;
end;
$$;

create trigger students_check_class
  before insert or update on public.students
  for each row execute function app.check_student_class();

create or replace function app.check_class_teacher()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  teacher_record record;
declare
  class_school   uuid;
declare
begin
  select p.school_id, p.role, p.is_active into teacher_record
  from public.profiles p where p.id = new.teacher_id;
  if teacher_record is null then
    raise exception 'Teacher profile does not exist' using errcode = '23503';
  end if;

  select c.school_id into class_school from public.classes c where c.id = new.class_id;
  if class_school is null then
    raise exception 'Class does not exist' using errcode = '23503';
  end if;
  if teacher_record.school_id <> class_school then
    raise exception 'A teacher can only be assigned to a class in their own school'
      using errcode = '23514';
  end if;
  if teacher_record.role <> 'teacher' then
    raise exception 'Only teachers can be assigned to classes' using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger class_teachers_check_teacher
  before insert or update on public.class_teachers
  for each row execute function app.check_class_teacher();

-- -----------------------------------------------------------------------------
-- Access helpers used by RLS.
-- SECURITY DEFINER reads the assignment tables without triggering their RLS,
-- which is what prevents policies from recursing into each other.
-- -----------------------------------------------------------------------------
create or replace function app.teaches_class(target_class uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.class_teachers ct
    join public.classes c on c.id = ct.class_id
    where ct.class_id = target_class
      and ct.teacher_id = auth.uid()
      and c.school_id = app.user_school_id()
  )
$$;

create or replace function app.can_access_student(target_student uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.students s
    where s.id = target_student
      and s.school_id = app.user_school_id()
      and (
        app.is_admin()
        or (s.class_id is not null and app.teaches_class(s.class_id))
      )
  )
$$;

revoke all on function app.null_if_blank(text) from public;
revoke all on function app.teaches_class(uuid) from public;
revoke all on function app.can_access_student(uuid) from public;
grant execute on function app.null_if_blank(text) to authenticated, service_role;
grant execute on function app.teaches_class(uuid) to authenticated, service_role;
grant execute on function app.can_access_student(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Privileges
-- -----------------------------------------------------------------------------
revoke all on table public.classes        from anon, authenticated;
revoke all on table public.class_teachers from anon, authenticated;
revoke all on table public.students       from anon, authenticated;

-- Authenticated users get the SQL privileges; RLS decides which rows they may touch.
grant select, insert, update, delete on public.classes  to authenticated;
grant select, insert, update, delete on public.class_teachers to authenticated;
grant select, insert, update, delete on public.class_teachers to service_role;

-- Students: teachers can SELECT (RLS limits rows); administrators can write (RLS limits rows).
grant select, insert, update, delete on public.students to authenticated;

grant select, insert, update, delete on public.classes        to service_role;
grant select, insert, update, delete on public.students       to service_role;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.classes        enable row level security;
alter table public.class_teachers enable row level security;
alter table public.students       enable row level security;

-- classes: admins see and manage all classes in their school;
-- teachers see only the classes they are assigned to.
create policy classes_select
  on public.classes for select to authenticated
  using (
    school_id = (select app.user_school_id())
    and ((select app.is_admin()) or (select app.teaches_class(id)))
  );

create policy classes_insert_admin
  on public.classes for insert to authenticated
  with check ((select app.is_admin()) and school_id = (select app.user_school_id()));

create policy classes_update_admin
  on public.classes for update to authenticated
  using      ((select app.is_admin()) and school_id = (select app.user_school_id()))
  with check ((select app.is_admin()) and school_id = (select app.user_school_id()));

create policy classes_delete_admin
  on public.classes for delete to authenticated
  using ((select app.is_admin()) and school_id = (select app.user_school_id()));

-- class_teachers: admins manage assignments; teachers see only their own rows.
create policy class_teachers_select
  on public.class_teachers for select to authenticated
  using (
    (select app.is_admin())
      and class_id in (select id from public.classes)
    or teacher_id = (select auth.uid())
  );

create policy class_teachers_insert_admin
  on public.class_teachers for insert to authenticated
  with check ((select app.is_admin()) and class_id in (select id from public.classes));

create policy class_teachers_update_admin
  on public.class_teachers for update to authenticated
  using      ((select app.is_admin()) and class_id in (select id from public.classes))
  with check ((select app.is_admin()) and class_id in (select id from public.classes));

create policy class_teachers_delete_admin
  on public.class_teachers for delete to authenticated
  using ((select app.is_admin()) and class_id in (select id from public.classes));

-- students: admins manage all students in their school;
-- teachers read only the active/inactive students in their assigned classes.
create policy students_select
  on public.students for select to authenticated
  using (
    school_id = (select app.user_school_id())
    and ((select app.is_admin()) or (class_id is not null and (select app.teaches_class(class_id))))
  );

create policy students_insert_admin
  on public.students for insert to authenticated
  with check ((select app.is_admin()) and school_id = (select app.user_school_id()));

create policy students_update_admin
  on public.students for update to authenticated
  using      ((select app.is_admin()) and school_id = (select app.user_school_id()))
  with check ((select app.is_admin()) and school_id = (select app.user_school_id()));

create policy students_delete_admin
  on public.students for delete to authenticated
  using ((select app.is_admin()) and school_id = (select app.user_school_id()));
