-- 0017 — Fees flow (M3): manual/cash payments + idempotent invoice generation.
--
-- The schema (0006) and RLS (0013) already model fee_plans, assignments,
-- invoices and payments. This migration adds the pieces the M3 owner flow needs:
--   1. A unique (student_id, period_label) key so invoice generation is a safe,
--      replayable upsert — an owner can hit "Generate" twice with no dupes.
--   2. An owner INSERT policy on payments (until now writes were service-role
--      webhooks only — see TECH_DEBT). Cash/UPI is recorded by the owner.
--   3. A trigger that keeps invoices.status derived from payments: an invoice
--      flips to 'paid' the moment its payments cover the amount. Online Razorpay
--      payments (service-role webhook insert) reuse the very same trigger.
--   4. generate_invoices(): SECURITY INVOKER, so the owner's RLS still gates
--      every row it touches. Bills the most recent applicable fee assignment for
--      each active student for a given period.

-- 1. Idempotent generation key.
alter table invoices add constraint invoices_student_period_uniq
  unique (student_id, period_label);

-- 2. Owner records a manual payment (cash / UPI / card).
create policy payments_insert_owner on payments for insert to authenticated
  with check (private.is_owner_of_invoice(invoice_id));

-- 3. Derive invoice.status from its payments. SECURITY DEFINER so the status
--    update isn't re-gated by RLS — authorization already happened on the
--    payment INSERT (owner policy) or the service-role webhook. Never resurrects
--    a cancelled invoice.
create or replace function private.sync_invoice_paid()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  _amount bigint;
  _paid bigint;
begin
  select amount_paise into _amount from invoices where id = new.invoice_id;
  select coalesce(sum(amount_paise), 0) into _paid from payments where invoice_id = new.invoice_id;
  if _amount is not null and _paid >= _amount then
    update invoices set status = 'paid', updated_at = now()
    where id = new.invoice_id and status not in ('paid', 'cancelled');
  end if;
  return new;
end;
$$;
revoke all on function private.sync_invoice_paid() from public;

create trigger payments_sync_invoice after insert on payments
  for each row execute function private.sync_invoice_paid();

-- 4. Generate one 'due' invoice per active, fee-assigned student for a period.
--    _period_month is the first day of the billed month (drives which assignment
--    applies); _period_label is the human string stored on the invoice.
create or replace function public.generate_invoices(
  _academy uuid,
  _period_label text,
  _period_month date,
  _due_date date
) returns integer
language plpgsql security invoker set search_path = public as $$
declare
  _count integer;
begin
  if auth.uid() is null then
    raise exception 'auth required' using errcode = '42501';
  end if;
  if not private.is_owner(_academy) then
    raise exception 'not permitted to bill this academy' using errcode = '42501';
  end if;

  with created as (
    insert into invoices (academy_id, student_id, period_label, amount_paise, due_date, status)
    select _academy, s.id, _period_label,
           greatest(fp.amount_paise - sfa.discount_paise, 0),
           _due_date, 'due'
    from students s
    join lateral (
      select a.* from student_fee_assignments a
      where a.student_id = s.id and a.start_month <= _period_month
      order by a.start_month desc
      limit 1
    ) sfa on true
    join fee_plans fp on fp.id = sfa.fee_plan_id
    where s.academy_id = _academy and s.status = 'active'
    on conflict (student_id, period_label) do nothing
    returning 1
  )
  select count(*)::int into _count from created;
  return _count;
end;
$$;
revoke all on function public.generate_invoices(uuid, text, date, date) from public;
grant execute on function public.generate_invoices(uuid, text, date, date) to authenticated;
