-- 0021 — Daily overdue sweep (M4): automate what 0020 exposed to the owner.
--
-- 0020 added mark_overdue_invoices(_academy): owner-gated, one academy, run by
-- hand from the Fees screen. A daily job should flip past-due invoices for every
-- academy without any owner present. This migration adds:
--   1. private.sweep_all_overdue() — SECURITY DEFINER, no auth.uid: a system job
--      that sweeps every academy at once. Not granted to authenticated (the UI
--      keeps using the owner-gated per-academy RPC); callable only by the cron
--      job / service role.
--   2. A pg_cron schedule to run it daily. Guarded on pg_available_extensions so
--      the migration is a no-op on the bare-Postgres RLS test harness (pg_cron
--      isn't even installable there), the same discipline as the storage
--      migration (0015). Where pg_cron *is* available (local Supabase + cloud) it
--      creates the extension and schedules the job — no manual dashboard step.

-- 1. System-wide sweep. Same WHERE as mark_overdue_invoices, minus the per-
--    academy scope and owner gate: flip every 'due' invoice past its due_date.
create or replace function private.sweep_all_overdue()
returns integer
language plpgsql security definer set search_path = public as $$
declare
  _count integer;
begin
  with swept as (
    update invoices
    set status = 'overdue', updated_at = now()
    where status = 'due'
      and due_date is not null
      and due_date < current_date
    returning 1
  )
  select count(*)::int into _count from swept;
  return _count;
end;
$$;
revoke all on function private.sweep_all_overdue() from public;

-- 2. Schedule it daily at 20:30 UTC ≈ 02:00 IST (a quiet hour for Indian
--    academies). Idempotent: re-running this migration re-points the same named
--    job rather than stacking duplicates. No-op where pg_cron isn't installed.
do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron not available; skipping overdue-sweep schedule';
    return;
  end if;

  create extension if not exists pg_cron;

  if exists (select 1 from cron.job where jobname = 'overdue-sweep-daily') then
    perform cron.unschedule('overdue-sweep-daily');
  end if;

  perform cron.schedule(
    'overdue-sweep-daily',
    '30 20 * * *',
    $c$select private.sweep_all_overdue();$c$
  );
end
$$;
