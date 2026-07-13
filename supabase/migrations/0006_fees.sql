-- 0006 — Fees: plans, assignments, invoices, payments.
-- ALL money is integer paise. Razorpay payments are deduped on
-- razorpay_payment_id (unique) — webhook idempotency (M3).

create table fee_plans (
  id uuid primary key default gen_random_uuid(),
  academy_id uuid not null references academies (id) on delete cascade,
  name text not null,
  amount_paise bigint not null check (amount_paise >= 0),
  period fee_period not null default 'monthly',
  admission_fee_paise bigint not null default 0 check (admission_fee_paise >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index fee_plans_academy_id_idx on fee_plans (academy_id);

create table student_fee_assignments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students (id) on delete cascade,
  fee_plan_id uuid not null references fee_plans (id) on delete cascade,
  discount_paise bigint not null default 0 check (discount_paise >= 0),
  start_month date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index student_fee_assignments_student_id_idx on student_fee_assignments (student_id);

create table invoices (
  id uuid primary key default gen_random_uuid(),
  academy_id uuid not null references academies (id) on delete cascade,
  student_id uuid not null references students (id) on delete cascade,
  period_label text not null,
  amount_paise bigint not null check (amount_paise >= 0),
  due_date date,
  status invoice_status not null default 'draft',
  razorpay_payment_link_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index invoices_academy_id_idx on invoices (academy_id);
create index invoices_student_id_idx on invoices (student_id);
create index invoices_status_idx on invoices (academy_id, status);

create table payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references invoices (id) on delete cascade,
  amount_paise bigint not null check (amount_paise >= 0),
  method text,
  razorpay_payment_id text unique,
  paid_at timestamptz,
  raw_webhook jsonb,
  created_at timestamptz not null default now()
);
create index payments_invoice_id_idx on payments (invoice_id);
