-- =============================================================================
-- Module 6: interventions
--
-- One follow-up case per risk prediction. A student flagged High or Medium is
-- an Open case until staff record otherwise; a newer prediction starts a new
-- case. Rows exist only once someone acts on a case.
-- =============================================================================

create table public.interventions (
  id             uuid primary key default gen_random_uuid(),
  student_id     uuid not null references public.students (id) on delete cascade,
  prediction_id  uuid not null references public.risk_predictions (id) on delete cascade,
  status         text not null default 'open'
                 constraint intervention_status_valid
                 check (status in ('open', 'acknowledged', 'resolved', 'dismissed')),
  note           text constraint intervention_note_length check (char_length(note) <= 1000),
  recorded_by    uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint intervention_prediction_key unique (prediction_id)
);

create index intervention_student_idx on public.interventions (student_id);
create index intervention_status_idx on public.interventions (status);

create trigger intervention_set_updated_at
  before update on public.interventions
  for each row execute function app.set_updated_at();

-- Same school checks as the academic records (student exists, recorder in its school).
create trigger intervention_check_student
  before insert or update on public.interventions
  for each row execute function app.check_record_student();

-- The prediction must belong to the same student.
create or replace function app.check_intervention_prediction()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.risk_predictions rp
    where rp.id = new.prediction_id and rp.student_id = new.student_id
  ) then
    raise exception 'The prediction does not belong to this student' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger intervention_check_prediction
  before insert or update on public.interventions
  for each row execute function app.check_intervention_prediction();

revoke all on table public.interventions from anon, authenticated;
grant select, insert, update, delete on public.interventions to authenticated;
grant select, insert, update, delete on public.interventions to service_role;

alter table public.interventions enable row level security;

create policy intervention_select on public.interventions for select to authenticated
  using ((select app.can_access_student(student_id)));
create policy intervention_insert on public.interventions for insert to authenticated
  with check ((select app.can_access_student(student_id)) and recorded_by = (select auth.uid()));
create policy intervention_update on public.interventions for update to authenticated
  using ((select app.can_access_student(student_id)))
  with check ((select app.can_access_student(student_id)) and recorded_by = (select auth.uid()));
create policy intervention_delete_admin on public.interventions for delete to authenticated
  using (
    (select app.is_admin())
    and exists (select 1 from public.students s where s.id = student_id)
  );
