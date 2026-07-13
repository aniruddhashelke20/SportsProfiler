-- 0008 — Quarterly standardized assessments.
-- POST-MVP: schema only. No UI is built in the MVP (testing-day UI,
-- age-group benchmarking and percentiles come later). Migrations exist now so
-- the data model is ready.

create table assessments (
  id uuid primary key default gen_random_uuid(),
  academy_id uuid not null references academies (id) on delete cascade,
  quarter_label text not null,
  assessment_date date,
  -- [ { key, label, unit, direction: 'higher_better' | 'lower_better' } ]
  metrics_schema jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index assessments_academy_id_idx on assessments (academy_id);

create table assessment_results (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references assessments (id) on delete cascade,
  student_id uuid not null references students (id) on delete cascade,
  -- metric key → measured value
  results jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assessment_id, student_id)
);
create index assessment_results_student_id_idx on assessment_results (student_id);
