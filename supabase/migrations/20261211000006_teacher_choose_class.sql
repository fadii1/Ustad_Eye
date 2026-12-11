-- =============================================================================
-- Teachers choose their own classes.
--
-- A teacher can list every class in their school and add or remove themselves
-- as its teacher. Admins can still assign and remove teachers as before.
-- These functions run as definer so a teacher can see class names they do not
-- teach yet; they never return students or records.
-- =============================================================================

create or replace function public.class_options()
returns table (id uuid, name text, section text, academic_year text, mine boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.name, c.section, c.academic_year,
         exists (
           select 1 from public.class_teachers ct
           where ct.class_id = c.id and ct.teacher_id = auth.uid()
         ) as mine
  from public.classes c
  where c.school_id = app.user_school_id()
    and app.user_role() = 'teacher'
  order by c.academic_year desc, c.name, c.section nulls first
$$;

create or replace function public.join_class(target_class uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if app.user_role() is distinct from 'teacher' then
    raise exception 'Only teachers can choose their classes' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.classes c
    where c.id = target_class and c.school_id = app.user_school_id()
  ) then
    raise exception 'Class not found' using errcode = 'P0002';
  end if;
  insert into public.class_teachers (class_id, teacher_id)
  values (target_class, auth.uid())
  on conflict do nothing;
end;
$$;

create or replace function public.leave_class(target_class uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if app.user_role() is distinct from 'teacher' then
    raise exception 'Only teachers can choose their classes' using errcode = '42501';
  end if;
  delete from public.class_teachers
  where class_id = target_class and teacher_id = auth.uid();
end;
$$;

revoke all on function public.class_options()   from public;
revoke all on function public.join_class(uuid)  from public;
revoke all on function public.leave_class(uuid) from public;
grant execute on function public.class_options()   to authenticated;
grant execute on function public.join_class(uuid)  to authenticated;
grant execute on function public.leave_class(uuid) to authenticated;
