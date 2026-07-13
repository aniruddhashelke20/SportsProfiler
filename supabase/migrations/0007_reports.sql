-- 0007 — Reporting engine (M4): session templates, session reports,
-- monthly reports, and the milestones log.

create table session_report_templates (
  id uuid primary key default gen_random_uuid(),
  academy_id uuid not null references academies (id) on delete cascade,
  name text not null,
  -- [ { key, label, type: 'rating_5' | 'text' | 'tags' } ]
  fields jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index session_report_templates_academy_id_idx on session_report_templates (academy_id);

create table session_reports (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references batches (id) on delete cascade,
  student_id uuid not null references students (id) on delete cascade,
  coach_user_id uuid not null references auth.users (id) on delete set null,
  session_date date not null,
  template_id uuid references session_report_templates (id) on delete set null,
  data jsonb not null default '{}'::jsonb,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index session_reports_student_id_idx on session_reports (student_id);
create index session_reports_batch_id_idx on session_reports (batch_id);
create index session_reports_coach_idx on session_reports (coach_user_id);

create table monthly_reports (
  id uuid primary key default gen_random_uuid(),
  academy_id uuid not null references academies (id) on delete cascade,
  student_id uuid not null references students (id) on delete cascade,
  month date not null, -- first of month
  -- auto-compiled: attendance %, sessions count, avg effort, per-skill
  -- averages + delta vs previous month
  stats jsonb not null default '{}'::jsonb,
  milestone_ids jsonb not null default '[]'::jsonb,
  coach_note text,
  next_focus text,
  status report_status not null default 'draft',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, month)
);
create index monthly_reports_academy_id_idx on monthly_reports (academy_id);
create index monthly_reports_student_id_idx on monthly_reports (student_id);

create table milestones_log (
  id uuid primary key default gen_random_uuid(),
  academy_id uuid not null references academies (id) on delete cascade,
  student_id uuid not null references students (id) on delete cascade,
  title text not null,
  awarded_by uuid references auth.users (id) on delete set null,
  awarded_on date not null default current_date,
  created_at timestamptz not null default now()
);
create index milestones_log_student_id_idx on milestones_log (student_id);
