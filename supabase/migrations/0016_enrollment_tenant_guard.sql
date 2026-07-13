-- 0016 — Tighten enrollment writes to prevent cross-tenant enrollment.
--
-- The original policy only checked ownership of the student. This also requires
-- the batch to be in an academy the caller owns, so a student can never be
-- enrolled into another academy's batch. See DECISIONS.md M2.

drop policy if exists enrollments_write on enrollments;
create policy enrollments_write on enrollments for all to authenticated
  using (private.is_owner_of_student(student_id))
  with check (
    private.is_owner_of_student(student_id) and private.is_owner_of_batch(batch_id)
  );
