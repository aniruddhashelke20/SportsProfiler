-- 0015 — Storage RLS for the private `student-photos` bucket.
--
-- Object path convention: {academy_id}/{student_id}/<file>.
--   staff  → full access to objects under their academy folder
--   parent → read objects under their own child's folder
--
-- Guarded so the migration is a no-op where the storage schema doesn't exist
-- (e.g. the bare-Postgres RLS test harness). On real Supabase it applies.

do $$
begin
  if to_regclass('storage.objects') is null then
    return;
  end if;

  -- Ensure the bucket exists (idempotent).
  insert into storage.buckets (id, name, public)
  values ('student-photos', 'student-photos', false)
  on conflict (id) do nothing;

  execute 'drop policy if exists student_photos_staff on storage.objects';
  execute $p$
    create policy student_photos_staff on storage.objects for all to authenticated
      using (
        bucket_id = 'student-photos'
        and private.is_staff(((storage.foldername(name))[1])::uuid)
      )
      with check (
        bucket_id = 'student-photos'
        and private.is_staff(((storage.foldername(name))[1])::uuid)
      )
  $p$;

  execute 'drop policy if exists student_photos_parent_read on storage.objects';
  execute $p$
    create policy student_photos_parent_read on storage.objects for select to authenticated
      using (
        bucket_id = 'student-photos'
        and private.is_guardian_of_student(((storage.foldername(name))[2])::uuid)
      )
  $p$;
end $$;
