-- 0011 — Trigger functions + RLS helper functions.
--
-- RLS helpers live in a dedicated `private` schema (NOT exposed via the API —
-- see config.toml api.schemas) and are SECURITY DEFINER so they bypass RLS when
-- reading user_roles / batch_coaches / guardian_students. This is what prevents
-- policy recursion: policies call these helpers instead of sub-querying the same
-- table they protect. See DECISIONS.md #4.

create schema if not exists private;

-- Policies (evaluated as the authenticated role) call private.* helpers, so
-- the role needs USAGE on the schema. EXECUTE is granted per-function below.
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Auto-create a profile row when an auth user is created.
-- ---------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (user_id, full_name, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.phone
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- RLS helper predicates. All SECURITY DEFINER + STABLE + fixed search_path.
-- ---------------------------------------------------------------------------

-- Any role (owner/coach/parent) within the academy.
create or replace function private.is_member(_academy uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from user_roles ur
    where ur.user_id = auth.uid() and ur.academy_id = _academy
  );
$$;

create or replace function private.has_role(_academy uuid, _role app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from user_roles ur
    where ur.user_id = auth.uid()
      and ur.academy_id = _academy
      and ur.role = _role
  );
$$;

create or replace function private.is_owner(_academy uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from user_roles ur
    where ur.user_id = auth.uid()
      and ur.academy_id = _academy
      and ur.role = 'owner'
  );
$$;

-- Staff = owner OR coach. Used for academy-wide read scope.
create or replace function private.is_staff(_academy uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from user_roles ur
    where ur.user_id = auth.uid()
      and ur.academy_id = _academy
      and ur.role in ('owner', 'coach')
  );
$$;

-- The current user coaches this specific batch.
create or replace function private.is_coach_of_batch(_batch uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from batch_coaches bc
    where bc.batch_id = _batch and bc.coach_user_id = auth.uid()
  );
$$;

-- The current user is a linked guardian of this specific student.
create or replace function private.is_guardian_of_student(_student uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from guardian_students gs
    join guardians g on g.id = gs.guardian_id
    where gs.student_id = _student and g.user_id = auth.uid()
  );
$$;

-- The current user is the coach that authored / is assigned to this session's
-- batch (used to scope attendance_records + session_reports writes).
create or replace function private.is_coach_of_session(_session uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from attendance_sessions s
    join batch_coaches bc on bc.batch_id = s.batch_id
    where s.id = _session and bc.coach_user_id = auth.uid()
  );
$$;

-- Restrict all these helpers to authenticated users.
revoke all on function private.is_member(uuid) from public;
revoke all on function private.has_role(uuid, app_role) from public;
revoke all on function private.is_owner(uuid) from public;
revoke all on function private.is_staff(uuid) from public;
revoke all on function private.is_coach_of_batch(uuid) from public;
revoke all on function private.is_guardian_of_student(uuid) from public;
revoke all on function private.is_coach_of_session(uuid) from public;
grant execute on function private.is_member(uuid) to authenticated;
grant execute on function private.has_role(uuid, app_role) to authenticated;
grant execute on function private.is_owner(uuid) to authenticated;
grant execute on function private.is_staff(uuid) to authenticated;
grant execute on function private.is_coach_of_batch(uuid) to authenticated;
grant execute on function private.is_guardian_of_student(uuid) to authenticated;
grant execute on function private.is_coach_of_session(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Attach updated_at triggers to every table that has the column.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'academies','branches','profiles','students','guardians','batches',
    'enrollments','attendance_sessions','attendance_records','fee_plans',
    'student_fee_assignments','invoices','session_report_templates',
    'session_reports','monthly_reports','assessments','assessment_results'
  ]
  loop
    execute format(
      'create trigger set_updated_at before update on %I
         for each row execute function private.set_updated_at()', t);
  end loop;
end $$;
