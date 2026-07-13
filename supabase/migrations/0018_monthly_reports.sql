-- 0018 — Monthly reports (M4, slice 1): auto-compiled attendance reports.
--
-- The schema (0007) and RLS (0013) already model monthly_reports, including the
-- parent "published only" read policy. This migration adds the owner flow that
-- populates it:
--   generate_monthly_reports(): SECURITY INVOKER (owner's RLS stays in force),
--   owner-gated. For every active student it compiles that month's attendance
--   into monthly_reports.stats and files a 'draft' report. Idempotent — a unique
--   (student_id, month) key + `on conflict do nothing` means a second "Generate"
--   for the same month only adds students not yet compiled, and never clobbers a
--   report an owner has already edited or published.
--
-- stats jsonb shape (all integers; nullable deltas when there is no prior data):
--   { sessions, present, absent, late, excused,
--     attendance_pct,            -- (present+late)/sessions, 0 when no sessions
--     prev_attendance_pct,       -- previous month, null when none
--     delta_pct }                -- current − previous, null when either missing
--
-- "Attended" = present OR late, matching the parent attendance calendar. Only
-- attendance feeds stats in this slice; per-skill averages arrive with the coach
-- session-report UI (see TECH_DEBT).

create or replace function public.generate_monthly_reports(
  _academy uuid,
  _month date
) returns integer
language plpgsql security invoker set search_path = public as $$
declare
  _count integer;
  _prev date := (_month - interval '1 month')::date;
  _next date := (_month + interval '1 month')::date;
begin
  if auth.uid() is null then
    raise exception 'auth required' using errcode = '42501';
  end if;
  if not private.is_owner(_academy) then
    raise exception 'not permitted to compile reports for this academy' using errcode = '42501';
  end if;

  with cur as (
    select ar.student_id,
           count(*)                                          as sessions,
           count(*) filter (where ar.status = 'present')     as present,
           count(*) filter (where ar.status = 'absent')      as absent,
           count(*) filter (where ar.status = 'late')        as late,
           count(*) filter (where ar.status = 'excused')     as excused,
           count(*) filter (where ar.status in ('present', 'late')) as attended
    from attendance_records ar
    join attendance_sessions ase on ase.id = ar.attendance_session_id
    where ase.session_date >= _month and ase.session_date < _next
    group by ar.student_id
  ),
  prev as (
    select ar.student_id,
           count(*)                                          as sessions,
           count(*) filter (where ar.status in ('present', 'late')) as attended
    from attendance_records ar
    join attendance_sessions ase on ase.id = ar.attendance_session_id
    where ase.session_date >= _prev and ase.session_date < _month
    group by ar.student_id
  ),
  created as (
    insert into monthly_reports (academy_id, student_id, month, stats, status)
    select _academy, s.id, _month,
      jsonb_build_object(
        'sessions',  coalesce(c.sessions, 0),
        'present',   coalesce(c.present, 0),
        'absent',    coalesce(c.absent, 0),
        'late',      coalesce(c.late, 0),
        'excused',   coalesce(c.excused, 0),
        'attendance_pct',
          case when coalesce(c.sessions, 0) > 0
               then round(100.0 * c.attended / c.sessions) else 0 end,
        'prev_attendance_pct',
          case when coalesce(p.sessions, 0) > 0
               then round(100.0 * p.attended / p.sessions) else null end,
        'delta_pct',
          case when coalesce(c.sessions, 0) > 0 and coalesce(p.sessions, 0) > 0
               then round(100.0 * c.attended / c.sessions)
                    - round(100.0 * p.attended / p.sessions)
               else null end
      ),
      'draft'
    from students s
    left join cur  c on c.student_id = s.id
    left join prev p on p.student_id = s.id
    where s.academy_id = _academy and s.status = 'active'
    on conflict (student_id, month) do nothing
    returning 1
  )
  select count(*)::int into _count from created;
  return _count;
end;
$$;
revoke all on function public.generate_monthly_reports(uuid, date) from public;
grant execute on function public.generate_monthly_reports(uuid, date) to authenticated;
