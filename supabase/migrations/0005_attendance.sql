-- 0005 — Attendance sessions and per-student records.
-- The attendance screen is the app's most important surface (M2). One session
-- per batch per day; records default to 'present' in the UI.

create table attendance_sessions (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references batches (id) on delete cascade,
  session_date date not null,
  marked_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (batch_id, session_date)
);
create index attendance_sessions_batch_id_idx on attendance_sessions (batch_id);

create table attendance_records (
  id uuid primary key default gen_random_uuid(),
  attendance_session_id uuid not null references attendance_sessions (id) on delete cascade,
  student_id uuid not null references students (id) on delete cascade,
  status attendance_status not null default 'present',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (attendance_session_id, student_id)
);
create index attendance_records_session_id_idx on attendance_records (attendance_session_id);
create index attendance_records_student_id_idx on attendance_records (student_id);
