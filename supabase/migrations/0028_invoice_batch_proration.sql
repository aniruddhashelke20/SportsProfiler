-- 0028 — Invoice generation: optional per-batch scope + mid-month proration.
--
-- Supersedes the 4-arg generate_invoices (0017) with two OPTIONAL params, so the
-- old positional/named call keeps working (existing callers + tests unchanged):
--   _batch_id — null = whole active roster (unchanged); else only students with
--               an active enrollment in that batch.
--   _prorate  — when true, a student who joined mid-month (their relevant active
--               enrollment start_date falls inside the billed month) is charged
--               full × billed_days / days_in_month, and a next-month joiner is
--               skipped (no ₹0 invoice). When false, behaviour is exactly as
--               before — every active assigned student billed the full amount.
--
-- Proration source is enrollments.start_date (the day the student joined the
-- batch); academy-wide billing uses the earliest active enrollment (academy join
-- date). A student with a fee assignment but no active enrollment prorates as
-- full (no start_date to prorate from) — same rows the old function billed.

drop function if exists public.generate_invoices(uuid, text, date, date);

create function public.generate_invoices(
  _academy uuid,
  _period_label text,
  _period_month date,
  _due_date date,
  _batch_id uuid default null,
  _prorate boolean default false
) returns integer
language plpgsql security invoker set search_path = public as $$
declare
  _count integer;
  _month_end date := (_period_month + interval '1 month' - interval '1 day')::date;
  _days_in_month int := extract(day from _month_end)::int;
begin
  if auth.uid() is null then
    raise exception 'auth required' using errcode = '42501';
  end if;
  if not private.is_owner(_academy) then
    raise exception 'not permitted to bill this academy' using errcode = '42501';
  end if;
  if _batch_id is not null and not exists (
    select 1 from batches where id = _batch_id and academy_id = _academy
  ) then
    raise exception 'batch not in this academy' using errcode = '42501';
  end if;

  with candidates as (
    select s.id as student_id,
           greatest(fp.amount_paise - sfa.discount_paise, 0) as full_paise,
           st.start_date
    from students s
    join lateral (
      select a.* from student_fee_assignments a
      where a.student_id = s.id and a.start_month <= _period_month
      order by a.start_month desc
      limit 1
    ) sfa on true
    join fee_plans fp on fp.id = sfa.fee_plan_id
    left join lateral (
      -- The join date to prorate from: this batch's enrollment when scoped,
      -- else the earliest active enrollment (academy join date).
      select min(e.start_date) as start_date
      from enrollments e
      where e.student_id = s.id and e.status = 'active'
        and (_batch_id is null or e.batch_id = _batch_id)
    ) st on true
    where s.academy_id = _academy and s.status = 'active'
      and (
        _batch_id is null
        or exists (
          select 1 from enrollments e2
          where e2.student_id = s.id and e2.status = 'active' and e2.batch_id = _batch_id
        )
      )
  ),
  created as (
    insert into invoices (academy_id, student_id, period_label, amount_paise, due_date, status)
    select _academy, c.student_id, _period_label,
           case
             when not _prorate then c.full_paise
             when c.start_date is null or c.start_date <= _period_month then c.full_paise
             else round(c.full_paise::numeric * (_month_end - c.start_date + 1) / _days_in_month)::bigint
           end,
           _due_date, 'due'
    from candidates c
    -- Under proration a next-month joiner has zero days in the billed month —
    -- skip rather than file a ₹0 invoice.
    where not (_prorate and c.start_date is not null and c.start_date > _month_end)
    on conflict (student_id, period_label) do nothing
    returning 1
  )
  select count(*)::int into _count from created;
  return _count;
end;
$$;
revoke all on function public.generate_invoices(uuid, text, date, date, uuid, boolean) from public;
grant execute on function public.generate_invoices(uuid, text, date, date, uuid, boolean) to authenticated;
