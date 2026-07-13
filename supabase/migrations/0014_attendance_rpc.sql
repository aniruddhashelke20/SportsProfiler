-- 0014 — Attendance upsert RPC.
--
-- SECURITY INVOKER: RLS still enforces coach/owner scope (a coach can only
-- write attendance for a batch they are assigned to). The RPC exists to make
-- saves ATOMIC and IDEMPOTENT — the same payload can be replayed safely when an
-- offline device reconnects (upsert on the natural keys). See DECISIONS.md M2.

create or replace function public.upsert_attendance(
  _batch_id uuid,
  _session_date date,
  _records jsonb
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  _session_id uuid;
  _rec jsonb;
begin
  if auth.uid() is null then
    raise exception 'auth required' using errcode = '42501';
  end if;

  insert into attendance_sessions (batch_id, session_date, marked_by)
  values (_batch_id, _session_date, auth.uid())
  on conflict (batch_id, session_date)
    do update set marked_by = auth.uid(), updated_at = now()
  returning id into _session_id;

  if _session_id is null then
    -- Row exists but RLS hid it from the update ⇒ not permitted for this user.
    raise exception 'not permitted to mark attendance for this batch' using errcode = '42501';
  end if;

  for _rec in select jsonb_array_elements(_records)
  loop
    insert into attendance_records (attendance_session_id, student_id, status)
    values (
      _session_id,
      (_rec ->> 'student_id')::uuid,
      (_rec ->> 'status')::attendance_status
    )
    on conflict (attendance_session_id, student_id)
      do update set status = excluded.status, updated_at = now();
  end loop;

  return _session_id;
end;
$$;

revoke all on function public.upsert_attendance(uuid, date, jsonb) from public;
grant execute on function public.upsert_attendance(uuid, date, jsonb) to authenticated;
