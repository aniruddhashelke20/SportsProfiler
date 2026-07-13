-- 0022 — notification_log gets academy_id (M4, closes a Data-model gap).
--
-- The log (0009) only carried user_id, so its RLS could express "read your own
-- notifications" but not "owner reads the academy's notifications" — the matrix
-- row was inexpressible (TECH_DEBT). And nothing wrote to it: payment receipts
-- were best-effort console SMS with no record. Adding academy_id fixes both:
-- the owner can audit what went out, and the payment path now logs a row.

alter table notification_log
  add column academy_id uuid references academies (id) on delete cascade;
create index notification_log_academy_id_idx on notification_log (academy_id);

-- Read: your own rows (a parent's SMS receipts) OR any row in an academy you own.
drop policy if exists notification_log_select on notification_log;
create policy notification_log_select on notification_log for select to authenticated
  using (
    user_id = auth.uid()
    or (academy_id is not null and private.is_owner(academy_id))
  );

-- Write: an owner (their server action) logs an academy notification. The
-- service-role webhook / provider callback path still bypasses RLS entirely.
create policy notification_log_insert_owner on notification_log for insert to authenticated
  with check (academy_id is not null and private.is_owner(academy_id));
