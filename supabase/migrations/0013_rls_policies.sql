-- 0013 — Row Level Security: enable + FORCE on every domain table, then the
-- full policy matrix. Tenancy and role scoping live HERE, not in app code.
--
-- Cross-table scope checks use SECURITY DEFINER helpers (below) so a policy
-- never sub-queries a table whose own RLS would hide the rows it needs to read.

-- ---------------------------------------------------------------------------
-- Derivation helpers (definer, stable). Keyed by the FK a table carries.
-- ---------------------------------------------------------------------------
create or replace function private.shares_academy_as_staff(_target uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from user_roles me
    join user_roles them on them.academy_id = me.academy_id
    where me.user_id = auth.uid() and me.role in ('owner','coach')
      and them.user_id = _target
  );
$$;

-- batch-keyed
create or replace function private.is_owner_of_batch(_batch uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from batches b join user_roles ur on ur.academy_id = b.academy_id
    where b.id = _batch and ur.user_id = auth.uid() and ur.role = 'owner'
  );
$$;
create or replace function private.is_staff_of_batch(_batch uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from batches b join user_roles ur on ur.academy_id = b.academy_id
    where b.id = _batch and ur.user_id = auth.uid() and ur.role in ('owner','coach')
  );
$$;
create or replace function private.is_guardian_in_batch(_batch uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from enrollments e
    join guardian_students gs on gs.student_id = e.student_id
    join guardians g on g.id = gs.guardian_id
    where e.batch_id = _batch and g.user_id = auth.uid()
  );
$$;

-- student-keyed
create or replace function private.is_owner_of_student(_student uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from students s join user_roles ur on ur.academy_id = s.academy_id
    where s.id = _student and ur.user_id = auth.uid() and ur.role = 'owner'
  );
$$;
create or replace function private.is_staff_of_student(_student uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from students s join user_roles ur on ur.academy_id = s.academy_id
    where s.id = _student and ur.user_id = auth.uid() and ur.role in ('owner','coach')
  );
$$;

-- session-keyed
create or replace function private.is_owner_of_session(_session uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from attendance_sessions s
    join batches b on b.id = s.batch_id
    join user_roles ur on ur.academy_id = b.academy_id
    where s.id = _session and ur.user_id = auth.uid() and ur.role = 'owner'
  );
$$;
create or replace function private.is_staff_of_session(_session uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from attendance_sessions s
    join batches b on b.id = s.batch_id
    join user_roles ur on ur.academy_id = b.academy_id
    where s.id = _session and ur.user_id = auth.uid() and ur.role in ('owner','coach')
  );
$$;

-- invoice-keyed
create or replace function private.is_owner_of_invoice(_invoice uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from invoices i join user_roles ur on ur.academy_id = i.academy_id
    where i.id = _invoice and ur.user_id = auth.uid() and ur.role = 'owner'
  );
$$;
create or replace function private.is_guardian_of_invoice(_invoice uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from invoices i
    join guardian_students gs on gs.student_id = i.student_id
    join guardians g on g.id = gs.guardian_id
    where i.id = _invoice and g.user_id = auth.uid()
  );
$$;

-- assessment-keyed
create or replace function private.is_owner_of_assessment(_assessment uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from assessments a join user_roles ur on ur.academy_id = a.academy_id
    where a.id = _assessment and ur.user_id = auth.uid() and ur.role = 'owner'
  );
$$;
create or replace function private.is_staff_of_assessment(_assessment uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from assessments a join user_roles ur on ur.academy_id = a.academy_id
    where a.id = _assessment and ur.user_id = auth.uid() and ur.role in ('owner','coach')
  );
$$;

do $$
declare fn text;
begin
  foreach fn in array array[
    'private.shares_academy_as_staff(uuid)',
    'private.is_owner_of_batch(uuid)','private.is_staff_of_batch(uuid)','private.is_guardian_in_batch(uuid)',
    'private.is_owner_of_student(uuid)','private.is_staff_of_student(uuid)',
    'private.is_owner_of_session(uuid)','private.is_staff_of_session(uuid)',
    'private.is_owner_of_invoice(uuid)','private.is_guardian_of_invoice(uuid)',
    'private.is_owner_of_assessment(uuid)','private.is_staff_of_assessment(uuid)'
  ]
  loop
    execute format('revoke all on function %s from public', fn);
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Base grants. RLS still filters rows; anon touches no domain table directly.
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- ---------------------------------------------------------------------------
-- Enable + FORCE RLS on all domain tables (default deny).
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'academies','branches','profiles','user_roles','students','guardians',
    'guardian_students','batches','batch_coaches','enrollments',
    'attendance_sessions','attendance_records','fee_plans',
    'student_fee_assignments','invoices','payments','session_report_templates',
    'session_reports','monthly_reports','milestones_log','assessments',
    'assessment_results','announcements','notification_log','invites'
  ]
  loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Policies. Convention: one policy per (table, command). All `to authenticated`.
-- ---------------------------------------------------------------------------

-- academies
create policy academies_select on academies for select to authenticated
  using (private.is_member(id));
create policy academies_update on academies for update to authenticated
  using (private.is_owner(id)) with check (private.is_owner(id));

-- branches
create policy branches_select on branches for select to authenticated
  using (private.is_member(academy_id));
create policy branches_write on branches for all to authenticated
  using (private.is_owner(academy_id)) with check (private.is_owner(academy_id));

-- profiles
create policy profiles_select on profiles for select to authenticated
  using (user_id = auth.uid() or private.shares_academy_as_staff(user_id));
create policy profiles_upsert on profiles for insert to authenticated
  with check (user_id = auth.uid());
create policy profiles_update on profiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- user_roles
create policy user_roles_select on user_roles for select to authenticated
  using (user_id = auth.uid() or private.is_owner(academy_id));
create policy user_roles_write on user_roles for all to authenticated
  using (private.is_owner(academy_id)) with check (private.is_owner(academy_id));

-- students
create policy students_select on students for select to authenticated
  using (private.is_staff(academy_id) or private.is_guardian_of_student(id));
create policy students_write on students for all to authenticated
  using (private.is_owner(academy_id)) with check (private.is_owner(academy_id));

-- guardians
create policy guardians_select on guardians for select to authenticated
  using (private.is_staff(academy_id) or user_id = auth.uid());
create policy guardians_write on guardians for all to authenticated
  using (private.is_owner(academy_id)) with check (private.is_owner(academy_id));

-- guardian_students
create policy guardian_students_select on guardian_students for select to authenticated
  using (private.is_staff_of_student(student_id) or private.is_guardian_of_student(student_id));
create policy guardian_students_write on guardian_students for all to authenticated
  using (private.is_owner_of_student(student_id)) with check (private.is_owner_of_student(student_id));

-- batches
create policy batches_select on batches for select to authenticated
  using (private.is_staff(academy_id) or private.is_guardian_in_batch(id));
create policy batches_write on batches for all to authenticated
  using (private.is_owner(academy_id)) with check (private.is_owner(academy_id));

-- batch_coaches
create policy batch_coaches_select on batch_coaches for select to authenticated
  using (private.is_staff_of_batch(batch_id) or coach_user_id = auth.uid());
create policy batch_coaches_write on batch_coaches for all to authenticated
  using (private.is_owner_of_batch(batch_id)) with check (private.is_owner_of_batch(batch_id));

-- enrollments
create policy enrollments_select on enrollments for select to authenticated
  using (private.is_staff_of_student(student_id) or private.is_guardian_of_student(student_id));
create policy enrollments_write on enrollments for all to authenticated
  using (private.is_owner_of_student(student_id)) with check (private.is_owner_of_student(student_id));

-- attendance_sessions
create policy att_sessions_select on attendance_sessions for select to authenticated
  using (private.is_staff_of_batch(batch_id) or private.is_guardian_in_batch(batch_id));
create policy att_sessions_write on attendance_sessions for all to authenticated
  using (private.is_coach_of_batch(batch_id) or private.is_owner_of_batch(batch_id))
  with check (private.is_coach_of_batch(batch_id) or private.is_owner_of_batch(batch_id));

-- attendance_records
create policy att_records_select on attendance_records for select to authenticated
  using (private.is_staff_of_session(attendance_session_id)
         or private.is_guardian_of_student(student_id));
create policy att_records_write on attendance_records for all to authenticated
  using (private.is_coach_of_session(attendance_session_id) or private.is_owner_of_session(attendance_session_id))
  with check (private.is_coach_of_session(attendance_session_id) or private.is_owner_of_session(attendance_session_id));

-- fee_plans (owner only; coaches + parents have no access)
create policy fee_plans_all on fee_plans for all to authenticated
  using (private.is_owner(academy_id)) with check (private.is_owner(academy_id));

-- student_fee_assignments (owner only)
create policy sfa_all on student_fee_assignments for all to authenticated
  using (private.is_owner_of_student(student_id)) with check (private.is_owner_of_student(student_id));

-- invoices
create policy invoices_select on invoices for select to authenticated
  using (private.is_owner(academy_id) or private.is_guardian_of_student(student_id));
create policy invoices_write on invoices for all to authenticated
  using (private.is_owner(academy_id)) with check (private.is_owner(academy_id));

-- payments (users read-only; writes come from service-role webhooks / M3 cash flow)
create policy payments_select on payments for select to authenticated
  using (private.is_owner_of_invoice(invoice_id) or private.is_guardian_of_invoice(invoice_id));

-- session_report_templates
create policy srt_select on session_report_templates for select to authenticated
  using (private.is_staff(academy_id));
create policy srt_write on session_report_templates for all to authenticated
  using (private.is_owner(academy_id)) with check (private.is_owner(academy_id));

-- session_reports
create policy session_reports_select on session_reports for select to authenticated
  using (private.is_staff_of_batch(batch_id) or private.is_guardian_of_student(student_id));
create policy session_reports_write on session_reports for all to authenticated
  using ((private.is_coach_of_batch(batch_id) and coach_user_id = auth.uid())
         or private.is_owner_of_batch(batch_id))
  with check ((private.is_coach_of_batch(batch_id) and coach_user_id = auth.uid())
         or private.is_owner_of_batch(batch_id));

-- monthly_reports (parents: published only)
create policy monthly_reports_select on monthly_reports for select to authenticated
  using (private.is_staff(academy_id)
         or (private.is_guardian_of_student(student_id) and status = 'published'));
create policy monthly_reports_write on monthly_reports for all to authenticated
  using (private.is_staff(academy_id)) with check (private.is_staff(academy_id));

-- milestones_log (staff award; parents read own child)
create policy milestones_select on milestones_log for select to authenticated
  using (private.is_staff(academy_id) or private.is_guardian_of_student(student_id));
create policy milestones_insert on milestones_log for insert to authenticated
  with check (private.is_staff(academy_id));
create policy milestones_modify on milestones_log for update to authenticated
  using (private.is_owner(academy_id)) with check (private.is_owner(academy_id));
create policy milestones_delete on milestones_log for delete to authenticated
  using (private.is_owner(academy_id));

-- assessments (post-MVP data; staff read, owner write)
create policy assessments_select on assessments for select to authenticated
  using (private.is_staff(academy_id));
create policy assessments_write on assessments for all to authenticated
  using (private.is_owner(academy_id)) with check (private.is_owner(academy_id));

-- assessment_results
create policy assessment_results_select on assessment_results for select to authenticated
  using (private.is_staff_of_assessment(assessment_id) or private.is_guardian_of_student(student_id));
create policy assessment_results_write on assessment_results for all to authenticated
  using (private.is_owner_of_assessment(assessment_id))
  with check (private.is_owner_of_assessment(assessment_id));

-- announcements
create policy announcements_select on announcements for select to authenticated
  using (
    private.is_staff(academy_id)
    or (batch_id is null and private.is_member(academy_id))
    or (batch_id is not null and private.is_guardian_in_batch(batch_id))
  );
create policy announcements_insert on announcements for insert to authenticated
  with check (private.is_staff(academy_id));
create policy announcements_modify on announcements for update to authenticated
  using (private.is_owner(academy_id)) with check (private.is_owner(academy_id));
create policy announcements_delete on announcements for delete to authenticated
  using (private.is_owner(academy_id));

-- notification_log (own rows; service role writes)
create policy notification_log_select on notification_log for select to authenticated
  using (user_id = auth.uid());

-- invites (staff read; managed via RPC. Owner may also write directly.)
create policy invites_select on invites for select to authenticated
  using (private.is_staff(academy_id));
create policy invites_write on invites for all to authenticated
  using (private.is_owner(academy_id)) with check (private.is_owner(academy_id));
