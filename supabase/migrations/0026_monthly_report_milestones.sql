-- 0026 — Fold the month's achievement badges into the compiled monthly report.
--
-- `monthly_reports.milestone_ids` has existed since 0007 but stayed empty (the
-- milestones UI, DECISIONS #28, wrote only to milestones_log). This extends
-- generate_monthly_reports (last defined with the skill fold in 0019, #27) to
-- capture, per student, the ids of every badge awarded within the report's
-- month, so a published report surfaces the month's achievements to the parent
-- alongside the attendance/skill stats.
--
-- The ids (not titles) are stored: the reader joins milestones_log live, so a
-- badge the owner later removes drops off the report too, and RLS keeps parents
-- to their own child's badges. Idempotency is unchanged — `on conflict do
-- nothing` means a re-compile never rewrites an existing report, so a badge
-- awarded *after* the month was first compiled won't appear retroactively (the
-- same "never clobber an owner's edits" contract as #22). Compiling after the
-- month ends — the default flow — captures every badge awarded that month.
--
-- Only the milestone fold is new; attendance + skill stats are identical to 0019.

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
  skill_avg as (
    select sr.student_id, e.key as skill, avg((e.value::text)::numeric) as avg
    from session_reports sr
    cross join lateral jsonb_each(sr.data) e
    where sr.session_date >= _month and sr.session_date < _next
      and jsonb_typeof(e.value) = 'number'
    group by sr.student_id, e.key
  ),
  skills as (
    select student_id, jsonb_object_agg(skill, round(avg, 1)) as skills
    from skill_avg
    group by student_id
  ),
  rated as (
    select student_id, count(distinct session_date) as sessions_rated
    from session_reports
    where session_date >= _month and session_date < _next
    group by student_id
  ),
  badges as (
    select ml.student_id,
           jsonb_agg(ml.id order by ml.awarded_on, ml.created_at) as ids
    from milestones_log ml
    where ml.academy_id = _academy
      and ml.awarded_on >= _month and ml.awarded_on < _next
    group by ml.student_id
  ),
  created as (
    insert into monthly_reports (academy_id, student_id, month, stats, milestone_ids, status)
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
               else null end,
        'skills',         coalesce(sk.skills, '{}'::jsonb),
        'sessions_rated', coalesce(rt.sessions_rated, 0)
      ),
      coalesce(b.ids, '[]'::jsonb),
      'draft'
    from students s
    left join cur    c  on c.student_id = s.id
    left join prev   p  on p.student_id = s.id
    left join skills sk on sk.student_id = s.id
    left join rated  rt on rt.student_id = s.id
    left join badges b  on b.student_id = s.id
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
