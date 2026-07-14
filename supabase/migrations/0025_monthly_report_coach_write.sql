-- 0025 — Coach monthly-report authoring (M4): batch-scope the monthly_reports
-- write policy so a coach can edit + publish reports for students in THEIR
-- batches, while the owner keeps academy-wide authoring.
--
-- Until now monthly_reports_write was academy-wide staff (is_staff = owner OR any
-- coach), but the UI gated compile/edit/publish to owners only (a coach saw the
-- monthly list read-only). Surfacing edit/publish to coaches needs the RLS to
-- match the product rule "a coach authors only their own students' reports" —
-- otherwise any academy coach could edit any student's report. See DECISIONS #35.
--
-- Read scope is unchanged: monthly_reports_select still lets all staff read the
-- academy's reports (coaches keep the read-only view of others') and parents read
-- their child's published reports. Compile stays owner-only (generate_monthly_reports).

-- A coach of a batch the student is actively enrolled in — the authoring scope,
-- matching the coach's session-report roster (active enrollment in a coached batch).
create or replace function private.is_coach_of_student(_student uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from enrollments e
    join batch_coaches bc on bc.batch_id = e.batch_id
    where e.student_id = _student
      and e.status = 'active'
      and bc.coach_user_id = auth.uid()
  );
$$;
revoke all on function private.is_coach_of_student(uuid) from public;
grant execute on function private.is_coach_of_student(uuid) to authenticated;

-- Owner: academy-wide. Coach: only their own students' reports.
drop policy if exists monthly_reports_write on monthly_reports;
create policy monthly_reports_write on monthly_reports for all to authenticated
  using (private.is_owner(academy_id) or private.is_coach_of_student(student_id))
  with check (private.is_owner(academy_id) or private.is_coach_of_student(student_id));
