-- 0027 — Owner dashboard rollup (M4): one RPC for the at-a-glance metrics.
--
-- The dashboard was a stub (student/batch/coach counts). This adds
-- public.dashboard_stats(_academy, _month) — SECURITY INVOKER (the owner's RLS
-- stays in force over every table it reads) and owner-gated, the same shape as
-- generate_invoices / generate_monthly_reports. It returns one jsonb with the
-- headline numbers, so the page makes a single round trip instead of six.
--
-- Money conventions match the Fees screen: `outstanding` is the full amount of
-- due + overdue invoices (partial payments still leave the whole invoice due,
-- #17). `collected` is month-scoped from the payments themselves (paid_at in the
-- IST month) — a truer "collected this month" than the all-time paid-invoice
-- sum on the Fees tile. Attendance % is (present+late)/sessions over the month's
-- academy-wide records ("attended" = present or late, matching #23/#37), null
-- when the month has no marked sessions. `reports_published` counts the month's
-- published monthly_reports.

create or replace function public.dashboard_stats(
  _academy uuid,
  _month date
) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  _next date := (_month + interval '1 month')::date;
  _result jsonb;
begin
  if auth.uid() is null then
    raise exception 'auth required' using errcode = '42501';
  end if;
  if not private.is_owner(_academy) then
    raise exception 'not permitted to read this academy''s dashboard' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'active_students', (
      select count(*) from students
      where academy_id = _academy and status = 'active'
    ),
    'collected_paise', (
      select coalesce(sum(p.amount_paise), 0)
      from payments p
      join invoices i on i.id = p.invoice_id
      where i.academy_id = _academy
        and (coalesce(p.paid_at, p.created_at) at time zone 'Asia/Kolkata')::date >= _month
        and (coalesce(p.paid_at, p.created_at) at time zone 'Asia/Kolkata')::date <  _next
    ),
    'outstanding_paise', (
      select coalesce(sum(amount_paise), 0) from invoices
      where academy_id = _academy and status in ('due', 'overdue')
    ),
    'overdue_count', (
      select count(*) from invoices
      where academy_id = _academy and status = 'overdue'
    ),
    'attendance', (
      select jsonb_build_object(
        'sessions', count(*),
        'attended', count(*) filter (where ar.status in ('present', 'late')),
        'pct', case when count(*) > 0
                    then round(100.0 * count(*) filter (where ar.status in ('present', 'late')) / count(*))
                    else null end
      )
      from attendance_records ar
      join attendance_sessions ase on ase.id = ar.attendance_session_id
      join batches b on b.id = ase.batch_id
      where b.academy_id = _academy
        and ase.session_date >= _month and ase.session_date < _next
    ),
    'reports_published', (
      select count(*) from monthly_reports
      where academy_id = _academy and month = _month and status = 'published'
    )
  ) into _result;

  return _result;
end;
$$;
revoke all on function public.dashboard_stats(uuid, date) from public;
grant execute on function public.dashboard_stats(uuid, date) to authenticated;
