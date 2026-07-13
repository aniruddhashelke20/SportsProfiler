-- Test-only bootstrap: a minimal shim of the Supabase-managed objects that the
-- migrations depend on (the `auth` schema, `extensions` schema, the anon /
-- authenticated / service_role roles, and auth.uid()).
--
-- In real Supabase these already exist. This lets the identical migration files
-- apply to a bare Postgres so the RLS matrix can be tested with zero external
-- services (no Docker, no Supabase CLI).

create schema if not exists extensions;

-- Supabase roles. NOLOGIN; tests SET ROLE into them from the superuser session.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
end $$;

grant usage on schema extensions to anon, authenticated, service_role;

-- Minimal auth schema + users table (only the columns our triggers/RPCs touch).
create schema if not exists auth;
grant usage on schema auth to anon, authenticated, service_role;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  phone text,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- auth.uid() reads the 'sub' claim from the request JWT, exactly like Supabase.
-- Tests set it per-connection via: select set_config('request.jwt.claims', ...).
create or replace function auth.uid()
returns uuid language sql stable as $$
  select nullif(
    current_setting('request.jwt.claims', true)::jsonb ->> 'sub', ''
  )::uuid;
$$;

grant execute on function auth.uid() to anon, authenticated, service_role;
