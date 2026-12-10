-- =============================================================================
-- Module 1: Foundation
--   * private "app" schema with access helpers
--   * schools, profiles
--   * Row Level Security + least-privilege grants
--
-- Roles in Supabase:
--   anon           not signed in. Gets NO access to our tables.
--   authenticated  a signed-in user (teacher or administrator).
--   service_role   the FastAPI backend only. Bypasses RLS. Never used in the browser.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Private helper schema (not exposed by the Supabase Data API, which only
-- serves the "public" schema).
-- -----------------------------------------------------------------------------
create schema if not exists app;
comment on schema app is 'Private helpers for RLS and triggers. Not exposed via the Data API.';

revoke all on schema app from public;
grant usage on schema app to authenticated, service_role;

create or replace function app.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- schools
-- -----------------------------------------------------------------------------
create table public.schools (
  id          uuid primary key default gen_random_uuid(),
  name        text not null
              constraint schools_name_length check (char_length(btrim(name)) between 2 and 200),
  code        text not null
              constraint schools_code_format check (code ~ '^[A-Za-z0-9_-]{2,30}$'),
  is_demo     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint schools_code_key unique (code)
);

comment on table  public.schools         is 'A school (tenant). Every other record belongs to exactly one school.';
comment on column public.schools.is_demo is 'True for the demo school only. The UI shows a permanent DEMO DATA banner.';

create trigger schools_set_updated_at
  before update on public.schools
  for each row execute function app.set_updated_at();

-- -----------------------------------------------------------------------------
-- profiles: one row per Supabase Auth user. The ROLE LIVES HERE, not in
-- user_metadata (which users can edit themselves).
-- Rows are created by the backend (service_role) only; there is no public sign-up.
-- -----------------------------------------------------------------------------
create table public.profiles (
  id                    uuid primary key references auth.users (id) on delete cascade,
  school_id             uuid not null references public.schools (id) on delete restrict,
  role                  text not null
                        constraint profiles_role_valid check (role in ('admin', 'teacher')),
  full_name             text not null
                        constraint profiles_full_name_length check (char_length(btrim(full_name)) between 2 and 120),
  email                 text not null
                        constraint profiles_email_format check (email ~ '^[^@\s]+@[^@\s]+$'),
  phone                 text
                        constraint profiles_phone_format check (phone is null or phone ~ '^\+?[0-9 ()-]{7,20}$'),
  is_active             boolean not null default true,
  must_change_password  boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create unique index profiles_email_lower_key on public.profiles (lower(email));
create index profiles_school_role_idx on public.profiles (school_id, role);

comment on table  public.profiles is 'Application profile for each Supabase Auth user, including the authorization role.';
comment on column public.profiles.must_change_password is 'True after an invite or temporary password. The UI forces a password change.';

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function app.set_updated_at();

-- -----------------------------------------------------------------------------
-- Access helpers used by RLS policies.
-- SECURITY DEFINER lets them read profiles without triggering RLS recursion.
-- search_path is pinned so they cannot be hijacked by objects in other schemas.
-- An inactive user has no role, so every policy built on these denies them.
-- -----------------------------------------------------------------------------
create or replace function app.user_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid() and p.is_active
$$;

create or replace function app.user_school_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.school_id
  from public.profiles p
  where p.id = auth.uid() and p.is_active
$$;

create or replace function app.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(app.user_role() = 'admin', false)
$$;

revoke all on function app.user_role()      from public;
revoke all on function app.user_school_id() from public;
revoke all on function app.is_admin()       from public;
grant execute on function app.user_role()      to authenticated, service_role;
grant execute on function app.user_school_id() to authenticated, service_role;
grant execute on function app.is_admin()       to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Guard: who may change profiles.is_active.
-- Column grants below already stop users from touching role, school_id, email
-- and must_change_password. is_active needs a rule that depends on WHO is asking,
-- which a column grant cannot express.
-- Only requests made as an end user ("authenticated") are restricted; the backend
-- (service_role) and migrations (postgres) are trusted.
-- -----------------------------------------------------------------------------
create or replace function app.guard_profile_update()
returns trigger
language plpgsql
as $$
begin
  if current_user = 'authenticated' and new.is_active is distinct from old.is_active then
    if not app.is_admin() then
      raise exception 'Only administrators can change account status'
        using errcode = '42501';
    end if;
    if new.id = auth.uid() then
      raise exception 'You cannot change the status of your own account'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_guard_update
  before update on public.profiles
  for each row execute function app.guard_profile_update();

-- -----------------------------------------------------------------------------
-- Privileges (least privilege). Supabase grants broad default privileges on new
-- tables, so we revoke first and grant back only what the app needs.
-- -----------------------------------------------------------------------------
revoke all on table public.schools  from anon, authenticated;
revoke all on table public.profiles from anon, authenticated;

grant select on public.schools  to authenticated;
grant select on public.profiles to authenticated;

-- Administrators may rename their school. is_demo and code are never editable by users.
grant update (name) on public.schools to authenticated;
-- Users may edit contact details. Admins may also (de)activate teachers (see guard above).
grant update (full_name, phone, is_active) on public.profiles to authenticated;

grant select, insert, update, delete on public.schools  to service_role;
grant select, insert, update, delete on public.profiles to service_role;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- (select auth.uid()) / (select app.fn()) wrappers let Postgres evaluate the
-- function once per query instead of once per row.
-- -----------------------------------------------------------------------------
alter table public.schools  enable row level security;
alter table public.profiles enable row level security;

-- schools -------------------------------------------------------------------
create policy schools_select_own
  on public.schools for select to authenticated
  using (id = (select app.user_school_id()));

create policy schools_update_admin
  on public.schools for update to authenticated
  using      ((select app.is_admin()) and id = (select app.user_school_id()))
  with check ((select app.is_admin()) and id = (select app.user_school_id()));

-- profiles ------------------------------------------------------------------
-- Everyone can read their own profile (even if deactivated, so the app can tell them why).
-- Administrators can read every profile in their school.
create policy profiles_select
  on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or ((select app.is_admin()) and school_id = (select app.user_school_id()))
  );

-- A user can edit their own contact details, but only while active.
create policy profiles_update_self
  on public.profiles for update to authenticated
  using      (id = (select auth.uid()) and (select app.user_role()) is not null)
  with check (id = (select auth.uid()));

-- Administrators can edit profiles in their own school.
create policy profiles_update_admin
  on public.profiles for update to authenticated
  using      ((select app.is_admin()) and school_id = (select app.user_school_id()))
  with check ((select app.is_admin()) and school_id = (select app.user_school_id()));

-- No INSERT or DELETE policies for authenticated: accounts are created and removed
-- only by the backend with the service role.
