-- 0003 — Students, guardians, and the guardian↔student join.
-- Parent visibility is scoped strictly through guardian_students (see RLS 0013).

create table students (
  id uuid primary key default gen_random_uuid(),
  academy_id uuid not null references academies (id) on delete cascade,
  branch_id uuid references branches (id) on delete set null,
  full_name text not null check (length(trim(full_name)) > 0),
  dob date,
  gender text,
  photo_url text,
  jersey_no int,
  batting_style text,
  bowling_style text,
  joined_on date not null default current_date,
  status student_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index students_academy_id_idx on students (academy_id);
create index students_branch_id_idx on students (branch_id);

create table guardians (
  id uuid primary key default gen_random_uuid(),
  academy_id uuid not null references academies (id) on delete cascade,
  -- Null until the guardian signs up via their invite; linked on accept.
  user_id uuid references auth.users (id) on delete set null,
  full_name text not null,
  phone text not null,
  relation text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index guardians_academy_id_idx on guardians (academy_id);
create index guardians_user_id_idx on guardians (user_id);
create index guardians_phone_idx on guardians (academy_id, phone);

create table guardian_students (
  guardian_id uuid not null references guardians (id) on delete cascade,
  student_id uuid not null references students (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (guardian_id, student_id)
);
create index guardian_students_student_id_idx on guardian_students (student_id);
