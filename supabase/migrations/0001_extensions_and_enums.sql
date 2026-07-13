-- 0001 — Extensions and enum types
-- Foundation for the CreaseOS multi-tenant data model.

create extension if not exists pgcrypto with schema extensions;

-- Roles a user can hold within a given academy (stored in user_roles, not JWT).
create type app_role as enum ('owner', 'coach', 'parent');

create type student_status as enum ('active', 'paused', 'left');

create type enrollment_status as enum ('active', 'ended');

create type attendance_status as enum ('present', 'absent', 'late', 'excused');

create type fee_period as enum ('monthly', 'quarterly', 'one_time');

create type invoice_status as enum ('draft', 'due', 'paid', 'overdue', 'cancelled');

create type report_status as enum ('draft', 'published');

create type notif_channel as enum ('push', 'sms');

create type invite_status as enum ('pending', 'accepted', 'expired');
