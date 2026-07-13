-- 0002 — Core tenancy: academies, branches, profiles, user_roles
-- Every domain table carries academy_id. Tenancy is enforced by RLS (0013),
-- never by application code alone.

create table academies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  city text not null,
  phone text,
  logo_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table branches (
  id uuid primary key default gen_random_uuid(),
  academy_id uuid not null references academies (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  address text,
  geo jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index branches_academy_id_idx on branches (academy_id);

-- Profile mirror of auth.users. Auto-created by trigger handle_new_user (0011).
create table profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  phone text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A user may hold roles in multiple academies. Uniqueness is per (user, academy,
-- role) so the same person can be e.g. owner of one academy and coach in another.
create table user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  academy_id uuid not null references academies (id) on delete cascade,
  role app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, academy_id, role)
);
create index user_roles_user_id_idx on user_roles (user_id);
create index user_roles_academy_id_idx on user_roles (academy_id);
