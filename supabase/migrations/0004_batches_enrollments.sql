-- 0004 — Batches, batch↔coach assignment, and enrollments.

create table batches (
  id uuid primary key default gen_random_uuid(),
  academy_id uuid not null references academies (id) on delete cascade,
  branch_id uuid references branches (id) on delete set null,
  name text not null check (length(trim(name)) > 0),
  age_group text,
  -- { days: ['mon','wed','fri'], start_time: '17:00', end_time: '18:30' }
  schedule jsonb not null default '{}'::jsonb,
  capacity int check (capacity is null or capacity > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index batches_academy_id_idx on batches (academy_id);
create index batches_branch_id_idx on batches (branch_id);

-- Which coaches run which batch. Drives coach write-scope in RLS.
create table batch_coaches (
  batch_id uuid not null references batches (id) on delete cascade,
  coach_user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (batch_id, coach_user_id)
);
create index batch_coaches_coach_user_id_idx on batch_coaches (coach_user_id);

create table enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students (id) on delete cascade,
  batch_id uuid not null references batches (id) on delete cascade,
  start_date date not null default current_date,
  end_date date,
  status enrollment_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index enrollments_student_id_idx on enrollments (student_id);
create index enrollments_batch_id_idx on enrollments (batch_id);
-- A student can only have one active enrollment per batch at a time.
create unique index enrollments_active_unique
  on enrollments (student_id, batch_id)
  where (status = 'active');
