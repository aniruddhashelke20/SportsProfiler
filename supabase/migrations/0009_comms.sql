-- 0009 — Announcements and the notification log.

create table announcements (
  id uuid primary key default gen_random_uuid(),
  academy_id uuid not null references academies (id) on delete cascade,
  -- null batch_id = whole-academy announcement
  batch_id uuid references batches (id) on delete cascade,
  title text not null,
  body text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index announcements_academy_id_idx on announcements (academy_id);
create index announcements_batch_id_idx on announcements (batch_id);

create table notification_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  channel notif_channel not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued',
  created_at timestamptz not null default now()
);
create index notification_log_user_id_idx on notification_log (user_id);
