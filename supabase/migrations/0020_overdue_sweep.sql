-- 0020 — Overdue sweep (M4): persist 'due' → 'overdue' for past-due invoices.
--
-- Until now 'overdue' was a display-only state — a 'due' invoice past its
-- due_date was rendered as overdue but never stored (DECISIONS #20, and the
-- M3 TECH_DEBT item). Recomputing at render can't drive filtering by stored
-- status, notifications, or reporting. This RPC flips the column so 'overdue'
-- becomes a real, queryable state. A scheduled job can call it daily; for now
-- the owner triggers it from the Fees screen.
--
-- Same shape as generate_invoices (0017): SECURITY INVOKER so the owner's RLS
-- still gates every row it touches, owner-gated, and idempotent — a second run
-- flips nothing new. Only 'due' invoices move; 'paid'/'cancelled'/'draft' and
-- invoices with no due_date or a future due_date are untouched.
create or replace function public.mark_overdue_invoices(_academy uuid)
returns integer
language plpgsql security invoker set search_path = public as $$
declare
  _count integer;
begin
  if auth.uid() is null then
    raise exception 'auth required' using errcode = '42501';
  end if;
  if not private.is_owner(_academy) then
    raise exception 'not permitted to sweep this academy' using errcode = '42501';
  end if;

  with swept as (
    update invoices
    set status = 'overdue', updated_at = now()
    where academy_id = _academy
      and status = 'due'
      and due_date is not null
      and due_date < current_date
    returning 1
  )
  select count(*)::int into _count from swept;
  return _count;
end;
$$;
revoke all on function public.mark_overdue_invoices(uuid) from public;
grant execute on function public.mark_overdue_invoices(uuid) to authenticated;
