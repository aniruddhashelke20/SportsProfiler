-- 0023 — Announcements: guard batch posts against cross-tenant batch ids (M4).
--
-- The 0013 insert policy only checked is_staff(academy_id). A staff member could
-- therefore post an announcement with their own academy_id but a batch_id from
-- ANOTHER academy — and its guardians (is_guardian_in_batch) would then read it.
-- Same cross-tenant class the enrollment guard (0016) closed. Require the batch,
-- when given, to belong to the announcement's academy.

-- Batch → academy membership check. SECURITY DEFINER so the policy can read
-- batches without being re-gated by RLS (mirrors the other private helpers).
create or replace function private.batch_in_academy(_batch uuid, _academy uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from batches b where b.id = _batch and b.academy_id = _academy
  );
$$;
revoke all on function private.batch_in_academy(uuid, uuid) from public;
grant execute on function private.batch_in_academy(uuid, uuid) to authenticated;

drop policy if exists announcements_insert on announcements;
create policy announcements_insert on announcements for insert to authenticated
  with check (
    private.is_staff(academy_id)
    and (batch_id is null or private.batch_in_academy(batch_id, academy_id))
  );
