-- 0012 — Tenancy RPCs (SECURITY DEFINER).
--
-- These perform privileged, multi-row operations that plain RLS inserts can't
-- express safely (e.g. creating an academy AND the caller's owner role before
-- any role exists). Each validates auth.uid() and does its own authorization.
-- See DECISIONS.md #3.

-- ---------------------------------------------------------------------------
-- Onboarding: create academy + first branch + first batch + owner role.
-- The caller becomes owner. Returns the new ids.
-- ---------------------------------------------------------------------------
create or replace function public.create_academy_with_owner(
  _name text,
  _city text,
  _phone text,
  _branch_name text,
  _branch_address text,
  _batch_name text,
  _age_group text default null,
  _capacity int default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  _uid uuid := auth.uid();
  _academy_id uuid;
  _branch_id uuid;
  _batch_id uuid;
begin
  if _uid is null then
    raise exception 'auth required' using errcode = '42501';
  end if;
  if coalesce(trim(_name), '') = '' or coalesce(trim(_city), '') = '' then
    raise exception 'academy name and city are required' using errcode = '22023';
  end if;

  insert into academies (name, city, phone)
  values (trim(_name), trim(_city), _phone)
  returning id into _academy_id;

  insert into user_roles (user_id, academy_id, role)
  values (_uid, _academy_id, 'owner');

  if coalesce(trim(_branch_name), '') <> '' then
    insert into branches (academy_id, name, address)
    values (_academy_id, trim(_branch_name), _branch_address)
    returning id into _branch_id;
  end if;

  if coalesce(trim(_batch_name), '') <> '' then
    insert into batches (academy_id, branch_id, name, age_group, capacity)
    values (_academy_id, _branch_id, trim(_batch_name), _age_group, _capacity)
    returning id into _batch_id;
  end if;

  return jsonb_build_object(
    'academy_id', _academy_id,
    'branch_id', _branch_id,
    'batch_id', _batch_id
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Owner invites a coach by phone. Returns the invite token.
-- ---------------------------------------------------------------------------
create or replace function public.invite_coach(
  _academy_id uuid,
  _phone text,
  _email text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  _uid uuid := auth.uid();
  _invite invites;
begin
  if _uid is null then
    raise exception 'auth required' using errcode = '42501';
  end if;
  if not private.is_owner(_academy_id) then
    raise exception 'only owners can invite coaches' using errcode = '42501';
  end if;
  if coalesce(trim(_phone), '') = '' then
    raise exception 'phone is required' using errcode = '22023';
  end if;

  insert into invites (academy_id, role, phone, email, invited_by)
  values (_academy_id, 'coach', trim(_phone), _email, _uid)
  returning * into _invite;

  return jsonb_build_object('invite_id', _invite.id, 'token', _invite.token);
end;
$$;

-- ---------------------------------------------------------------------------
-- Owner or coach adds a student + guardian, and issues the guardian invite.
-- Done as one privileged op so staff can onboard families in a single step
-- (spec: "owner/coach adds student + guardian phone → guardian gets invite").
-- Coaches don't get a general students INSERT grant; this vetted path is how
-- they add students. See DECISIONS.md #5.
-- ---------------------------------------------------------------------------
create or replace function public.add_student_with_guardian(
  _academy_id uuid,
  _student_name text,
  _guardian_name text,
  _guardian_phone text,
  _relation text default null,
  _branch_id uuid default null,
  _dob date default null,
  _gender text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  _uid uuid := auth.uid();
  _student_id uuid;
  _guardian_id uuid;
  _invite invites;
begin
  if _uid is null then
    raise exception 'auth required' using errcode = '42501';
  end if;
  if not private.is_staff(_academy_id) then
    raise exception 'only owners and coaches can add students' using errcode = '42501';
  end if;
  if coalesce(trim(_student_name), '') = '' then
    raise exception 'student name is required' using errcode = '22023';
  end if;
  if coalesce(trim(_guardian_phone), '') = '' then
    raise exception 'guardian phone is required' using errcode = '22023';
  end if;

  insert into students (academy_id, branch_id, full_name, dob, gender)
  values (_academy_id, _branch_id, trim(_student_name), _dob, _gender)
  returning id into _student_id;

  insert into guardians (academy_id, full_name, phone, relation)
  values (_academy_id, coalesce(nullif(trim(_guardian_name), ''), 'Guardian'),
          trim(_guardian_phone), _relation)
  returning id into _guardian_id;

  insert into invites (academy_id, role, phone, student_id, guardian_id, invited_by)
  values (_academy_id, 'parent', trim(_guardian_phone), _student_id, _guardian_id, _uid)
  returning * into _invite;

  return jsonb_build_object(
    'student_id', _student_id,
    'guardian_id', _guardian_id,
    'invite_id', _invite.id,
    'token', _invite.token
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Look up an invite by token (public-ish read for the acceptance page).
-- Returns only display-safe fields. SECURITY DEFINER so an unauthenticated
-- visitor can render the invite page before signing in.
-- ---------------------------------------------------------------------------
create or replace function public.get_invite(_token text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  _row record;
begin
  select i.role, i.status, i.expires_at, a.name as academy_name, s.full_name as student_name
    into _row
  from invites i
  join academies a on a.id = i.academy_id
  left join students s on s.id = i.student_id
  where i.token = _token;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'role', _row.role,
    'status', case when _row.expires_at < now() then 'expired' else _row.status end,
    'academy_name', _row.academy_name,
    'student_name', _row.student_name
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Accept an invite. The signed-in user is linked to the academy.
-- Idempotent: re-accepting an already-accepted invite by the same user is a
-- no-op success. Token possession is the authorization (unguessable token
-- delivered to the invitee's phone). Phone binding is future hardening
-- (TECH_DEBT.md).
-- ---------------------------------------------------------------------------
create or replace function public.accept_invite(_token text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  _uid uuid := auth.uid();
  _inv invites;
begin
  if _uid is null then
    raise exception 'auth required' using errcode = '42501';
  end if;

  select * into _inv from invites where token = _token for update;
  if not found then
    raise exception 'invite not found' using errcode = 'no_data_found';
  end if;

  -- Idempotency: same user re-accepting.
  if _inv.status = 'accepted' and _inv.accepted_by = _uid then
    return jsonb_build_object('academy_id', _inv.academy_id, 'role', _inv.role, 'already', true);
  end if;

  if _inv.status <> 'pending' or _inv.expires_at < now() then
    update invites set status = 'expired' where id = _inv.id and status = 'pending';
    raise exception 'invite is no longer valid' using errcode = '22023';
  end if;

  if _inv.role = 'coach' then
    insert into user_roles (user_id, academy_id, role)
    values (_uid, _inv.academy_id, 'coach')
    on conflict (user_id, academy_id, role) do nothing;

  elsif _inv.role = 'parent' then
    -- Attach the auth user to the pre-created guardian row.
    if _inv.guardian_id is not null then
      update guardians set user_id = _uid where id = _inv.guardian_id;
    end if;
    -- Ensure the guardian↔student link exists (auto-link on signup).
    if _inv.guardian_id is not null and _inv.student_id is not null then
      insert into guardian_students (guardian_id, student_id)
      values (_inv.guardian_id, _inv.student_id)
      on conflict do nothing;
    end if;
    insert into user_roles (user_id, academy_id, role)
    values (_uid, _inv.academy_id, 'parent')
    on conflict (user_id, academy_id, role) do nothing;
  end if;

  update invites
     set status = 'accepted', accepted_by = _uid, accepted_at = now()
   where id = _inv.id;

  return jsonb_build_object('academy_id', _inv.academy_id, 'role', _inv.role, 'already', false);
end;
$$;

-- Expose RPCs to signed-in users. get_invite is also callable pre-auth (anon).
revoke all on function public.create_academy_with_owner(text,text,text,text,text,text,text,int) from public;
grant execute on function public.create_academy_with_owner(text,text,text,text,text,text,text,int) to authenticated;
revoke all on function public.invite_coach(uuid,text,text) from public;
grant execute on function public.invite_coach(uuid,text,text) to authenticated;
revoke all on function public.add_student_with_guardian(uuid,text,text,text,text,uuid,date,text) from public;
grant execute on function public.add_student_with_guardian(uuid,text,text,text,text,uuid,date,text) to authenticated;
revoke all on function public.accept_invite(text) from public;
grant execute on function public.accept_invite(text) to authenticated;
grant execute on function public.get_invite(text) to anon, authenticated;
