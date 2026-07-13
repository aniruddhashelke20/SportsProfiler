-- 0010 — Invites.
-- Not in the original schema list, but required by the M1 invite flows (owner
-- invites coach by phone; owner/coach adds student + guardian phone → guardian
-- invite link). See DECISIONS.md #2.
--
-- An invite carries an unguessable token. Acceptance happens through the
-- accept_invite RPC (0012), which links the accepting user to the academy
-- (coach role) or to the student via guardian_students (guardian role).

create table invites (
  id uuid primary key default gen_random_uuid(),
  academy_id uuid not null references academies (id) on delete cascade,
  role app_role not null,
  phone text not null,
  email text,
  -- For guardian invites: the student this guardian will be linked to.
  student_id uuid references students (id) on delete cascade,
  -- For guardian invites: the pre-created guardian row to attach the user to.
  guardian_id uuid references guardians (id) on delete set null,
  invited_by uuid references auth.users (id) on delete set null,
  token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  status invite_status not null default 'pending',
  expires_at timestamptz not null default (now() + interval '14 days'),
  accepted_by uuid references auth.users (id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  -- Guardian (parent) invites must name a student; coach invites must not.
  constraint invites_role_shape check (
    (role = 'parent' and student_id is not null) or
    (role = 'coach' and student_id is null)
  )
);
create index invites_academy_id_idx on invites (academy_id);
create index invites_token_idx on invites (token);
create index invites_phone_idx on invites (phone);
