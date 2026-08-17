# CreaseOS — project brief / agent handoff prompt

> Paste everything below to another Claude agent as context.

---

You are picking up work on **CreaseOS**, an existing, substantially built
codebase at `~/Desktop/Cricket App`. Read this brief fully before touching
anything, then read `DECISIONS.md` (44 numbered architecture decisions, the
project's real spec) and `TECH_DEBT.md` (everything deliberately deferred, with
strikethroughs marking what has since been done).

## 1. The product vision

CreaseOS is a **multi-tenant SaaS for cricket academies in India**. One app,
three roles, one academy per tenant (a user may belong to several):

- **Owner** — runs the business: creates the academy/branches/batches, invites
  coaches, enrolls students, defines fee plans, generates invoices, chases
  overdues, compiles and publishes monthly reports, posts announcements, sees a
  dashboard rollup.
- **Coach** — the highest-frequency user: marks attendance for a batch in
  seconds on a phone (often with bad signal), logs per-student session reports
  (skill ratings + notes), authors/publishes monthly reports for their own
  batches' students, posts announcements.
- **Parent/guardian** — the retention surface: sees only their own child(ren) —
  attendance calendar with a month-scoped %, published monthly reports with
  skill bars and the coach's note, achievement badges, and their invoices (pay
  online via a Razorpay link).

**End goal:** the operating system a small-to-mid Indian cricket academy runs
its whole business on — admissions, batches, attendance, coaching feedback,
parent communication, and fee collection — installable as a PWA on a coach's
phone, working offline where it matters, and billing/notifying through Indian
rails (Razorpay, MSG91 SMS/WhatsApp, phone-OTP auth, ₹, IST).

**Design ethos, non-negotiable and visible everywhere in the code:**
1. **Tenant isolation is priority #1.** Every table is RLS-protected; the RLS
   matrix is proven by a real Postgres test harness, not by trust in the UI.
2. **Mobile-first, low-friction.** Attendance is one tap per student and one
   Save. Copy is sentence case. The shell is a role-aware bottom nav.
3. **Idempotency everywhere on the write path** — every bulk/queued operation
   is safe to press twice.
4. **India-native:** money is integer **paise**, all timestamps `timestamptz`
   with `Asia/Kolkata` applied only at display, phones stored E.164 (`+91…`),
   i18n dictionary from day one (English shipped; `hi` falls back to `en`).

## 2. Stack

- **Next.js 14 App Router**, TypeScript, React Server Components + server
  actions. Client components only where genuinely interactive.
- **Supabase** — Postgres, Auth (phone OTP + email magic link via
  `@supabase/ssr`, cookie sessions, middleware refresh), Storage (private
  `student-photos` bucket, signed URLs), and **RLS as the authorization layer**.
- **Tailwind + shadcn-style UI** (`components/ui/*` — button, card, input,
  label only; the rest is hand-rolled).
- **Razorpay** payment links + signed webhook. **MSG91** SMS.
- **pnpm**, **Vitest**, `zod` validators, `date-fns` / `date-fns-tz`.

## 3. Repository map

```
app/
  (app)/        role-gated screens: dashboard, students[/id,/new], batches[/id,/new],
                attendance, my-batches, fees[/plans,/invoices/[id]], reports[/template],
                announcements, home (parent), more, settings/staff
  (onboarding)/ owner onboarding wizard
  (public)/     login, invite/[token]
  actions/      server actions: auth, onboarding, invites, students, batches,
                fees, reports, templates, milestones, announcements
  api/          auth/callback, webhooks/razorpay
  offline/      the service worker's offline fallback page
components/     app-shell (role nav), forms/*, reports/*, attendance/*,
                milestones/*, announcements/*, pwa/register-sw, ui/*
lib/
  auth/context.ts       getUserContext(): memberships, active academy (cookie),
                        highest-ranked role (owner > coach > parent), roleHome()
  supabase/             server / client / admin (service role) / middleware
  offline/queue.ts      IndexedDB attendance queue + online-event replay
  notify/               index.ts (server-only singleton, resolveNotifier) +
                        msg91.ts (pure, injectable fetch, unit-tested)
  payments/razorpay.ts  pure: signature verify, event→payment map, link request
  reports/              skills.ts (defaults), templates.ts (resolveFields,
                        cleanFieldValue), month-nav.ts
  attendance/summary.ts month scoping for the parent calendar
  data.ts, format.ts (₹/IST), validators.ts (zod), i18n/
supabase/
  migrations/0001–0028  full schema, RLS, RPCs, triggers, cron
  seed/seed.ts          demo academy, coaches, 40 students, invoices
  test/                 self-contained Postgres harness (initdb/pg_ctl + auth shim)
tests/                  18 files, 151 tests
DECISIONS.md            44 ADRs — the real spec, read this
TECH_DEBT.md            what's deferred and to which milestone
```

## 4. Data model (25 tables, all RLS-protected)

`academies, branches, profiles, user_roles, invites` · `students, guardians,
guardian_students` · `batches, batch_coaches, enrollments` ·
`attendance_sessions, attendance_records` · `fee_plans,
student_fee_assignments, invoices, payments` · `monthly_reports,
session_reports, session_report_templates, milestones_log` · `announcements,
notification_log` · `assessments, assessment_results` (schema-only, no UI —
reserved for a future skills-assessment feature).

**RLS pattern (critical to understand before writing any policy or query):**
helper functions live in a `private` schema, `SECURITY DEFINER` + `STABLE`
(`is_owner`, `is_staff`, `is_coach_of_batch`, `is_coach_of_student`,
`is_guardian_of_student`, `is_owner_of_invoice`, `batch_in_academy`, …).
Policies call the helpers instead of sub-querying the protected table — this is
what prevents policy recursion and lets a policy read scope tables that are
themselves protected. The `private` schema is **not** exposed via PostgREST.

**RPCs.** Bootstrapping and bulk operations that can't be plain RLS inserts:
`create_academy_with_owner`, `invite_coach`, `add_student_with_guardian`,
`get_invite`, `accept_invite` (all `SECURITY DEFINER`, each validating
`auth.uid()` itself); `upsert_attendance`, `generate_invoices`,
`mark_overdue_invoices`, `generate_monthly_reports`, `dashboard_stats` (all
`SECURITY INVOKER` + owner/role-gated, so the caller's RLS stays in force);
`private.sweep_all_overdue` (definer, no owner gate — the pg_cron counterpart).

**Money invariant:** `invoices.status` is **derived from `payments`**, never set
by hand. An `AFTER INSERT` trigger (`private.sync_invoice_paid`) flips an
invoice to `paid` once payments cover the amount. Manual cash/UPI (owner RLS
insert) and the Razorpay webhook (service-role upsert deduped on
`razorpay_payment_id`) both just insert a `payments` row — one settle path.
Cancelled invoices are never resurrected.

## 5. What is built (milestones 1–4 complete, 5 mostly)

**M1 Foundation** — full schema + RLS matrix up front; phone-OTP/magic-link
auth; role-aware app shell; owner onboarding wizard; coach invites and guardian
invites via token links; the Postgres test harness.

**M2 Students / batches / attendance** — batch CRUD with day chips, times,
capacity, coach assignment; student CRUD + photo upload to private Storage;
enrollment (with a cross-tenant guard, migration 0016); **the attendance
marker**: full roster defaults to Present, one tap cycles
Present→Absent→Late, one sticky Save through the idempotent
`upsert_attendance` RPC; **offline queue** — a Save while offline goes to
IndexedDB and replays on the `online` event, with Offline/Syncing/Synced
status; parent attendance calendar with month chips and a month-scoped
attendance %.

**M3 Fees & payments** — fee plans, per-student assignment with discount and
start month; idempotent `generate_invoices` (unique `(student_id,
period_label)`, bills from the most recent effective assignment); record
cash/UPI payment (full and partial); cancel; parent read-only invoice view.

**M4 Reporting engine** — `generate_monthly_reports` compiles a draft per
active student with attendance stats baked into `stats` jsonb (sessions,
present/absent/late/excused, `attendance_pct` = (present+late)/sessions, plus
the previous month's % and the delta); **session reports** — coaches log
per-student ratings + notes, idempotent on `(batch_id, student_id,
session_date)`; the monthly compile **folds session-report skill averages** into
`stats.skills`; **per-academy report templates** with typed fields
(`rating_5` / `text` / `tags`) — only ratings fold into monthly averages;
**achievement badges** (`milestones_log`, staff award / owner remove) folded
into the compiled report's `milestone_ids`; **publish/unpublish is the parent
visibility gate**; coaches author monthly reports for their own batches'
students (0025), owner academy-wide; `?month=` chip navs on reports and the
parent calendar (server components, URL params, pure unit-tested helpers);
persisted `due → overdue` sweep (owner-triggered + daily pg_cron at 20:30 UTC ≈
02:00 IST); announcements (staff post academy-wide or batch-scoped, owner
manages); academy-scoped `notification_log`; **owner dashboard** = one
`dashboard_stats` rollup RPC → six tiles (collected this IST month,
outstanding, active students, attendance %, overdue count, reports published).

**M5 PWA / comms / online payments (current branch
`feat/m5-pwa-comms-payments`)** —
- **Installable PWA**: hand-written `public/manifest.webmanifest` + real PNG
  icons + a deliberately conservative `public/sw.js` — same-origin GET only,
  network-first navigations with an `/offline` fallback, stale-while-revalidate
  for `/_next/static` and icons, **everything else passes straight through** so
  it can never serve stale Supabase data or a stale session. Registered in
  production only. Keeps the shell reachable so the M2 attendance queue
  survives a full app close.
- **MSG91 SMS adapter** behind the existing `Notifier` interface;
  `SMS_PROVIDER=msg91` swaps it in, anything else (including missing keys)
  falls back to the console adapter. Pure request-building + Indian phone
  normalisation are unit-tested. WhatsApp is a logged no-op (needs approved
  templates).
- **Razorpay online payments**: `createPaymentLinkAction` mints a payment link
  for the invoice's *outstanding* amount and stamps
  `razorpay_payment_link_id`; the webhook verifies the HMAC over the **raw**
  body then service-role upserts a `payments` row — the same trigger settles it.
  200 on any well-formed event (so retries stop), 4xx only on bad
  signature/body, 500 on a real DB error.
- **Back-dated session-report prefill** (on-demand RLS-scoped fetch, stale-
  response guard, Save disabled mid-load).
- **Per-batch invoice billing + mid-month proration** (migration 0028): new
  `_batch_id` and `_prorate` params, both **defaulted**, so every existing
  caller is untouched. Proration is by calendar days from
  `enrollments.start_date`; a next-month joiner is skipped rather than billed ₹0.

## 6. Current repo state

- Branch **`feat/m5-pwa-comms-payments`**, working tree clean. `main` is
  behind (last main commit: the M4 announcements work) — the M4 tail (report
  templates, coach-authored reports, month navs, dashboard rollup) and all of
  M5 live on the feature branch. **There is no git remote.**
- `pnpm test` → **151 passing / 18 files**. `pnpm build`, `pnpm typecheck`,
  `pnpm lint` clean.
- Tests run **without Docker** via a throwaway Postgres cluster:
  `PATH="/opt/homebrew/bin:$PATH" pnpm test`. They apply every migration and
  exercise the RLS matrix as `role authenticated` with a simulated `auth.uid()`.
  Migrations that need real Supabase (`storage`, `pg_cron`) are guarded so they
  no-op on the bare harness — **keep that discipline for any new migration.**

## 7. Hard constraints in this environment

- **No Docker / no Supabase CLI** on the dev machine → `pnpm db:start`,
  `pnpm db:seed`, live auth, Storage uploads and the pg_cron timer have never
  been exercised end-to-end here.
- **No live third-party keys** — MSG91 sends and Razorpay link creation/webhook
  delivery are proven only at the wire-format level by unit tests.
- Therefore: prove new work with the Postgres harness + pure unit tests, and
  record anything only verifiable on a live stack in `TECH_DEBT.md` rather than
  claiming it works.
- `next.config.mjs` disables server-bundle scope hoisting to dodge a
  `date-fns-tz@3` → `date-fns@3` barrel re-export bug that breaks `next build`.
  Don't remove it without re-testing the build.

## 8. Known open items (full list in TECH_DEBT.md)

- **Playwright E2E** — the offline runtime (SW serving `/offline`, IndexedDB
  queue replay on reconnect) and the auth flow are untested; needs the Supabase
  stack.
- **Live-stack verification** — Razorpay test-mode keys + a public callback
  URL; MSG91 authkey + DLT-registered sender/template; the daily pg_cron sweep.
- **Invite acceptance is token-possession only** — `accept_invite` doesn't bind
  the accepting user's phone to `invites.phone`. Do it once live SMS is in.
- **Session-report capture isn't offline-tolerant** (attendance is; this writes
  straight through).
- **Renaming/removing a template field doesn't rewrite history** — old keys
  persist in past `session_reports.data` and compiled `stats`.
- **A badge awarded after a month is first compiled won't appear
  retroactively** — recompile is a no-op by design.
- **No per-student invoice cherry-pick** (batch is the granularity); proration
  is by calendar days, not sessions.
- **Academy switcher cycles on tap**, no picker UI. **Hindi dictionary** not
  written. **`assessments` / `assessment_results`** are schema-only.
- Reports and the parent calendar filter **in JS over a full fetch** — fine at
  MVP volume, switch to date-range queries if history grows.

## 9. How to work in this codebase

1. **Read `DECISIONS.md` before designing anything** — it explains not just
   what was chosen but why, and later ADRs supersede earlier ones (e.g. #29
   supersedes #20 on stored `overdue`). When you make a real architectural
   call, **append a new numbered ADR** in the same voice and update
   `TECH_DEBT.md` (strike through what you closed, add what you deferred).
2. **Enforce authorization in RLS, never only in the UI.** New table → new
   policies → new tests in `tests/`. Add a `private.` definer helper rather
   than sub-querying a protected table in a policy.
3. **Any bulk or queued write must be idempotent** on a natural key
   (`on conflict do nothing` / `do update`), so it survives a retry, a
   double-tap, or an offline replay.
4. **Prefer server components + server actions.** Reach for `"use client"` only
   for genuine interactivity; selection state that can live in a URL param
   should.
5. **Extract pure logic** (resolvers, formatters, wire-format builders,
   normalisers) into `lib/` with **no `server-only` guard and injectable
   `fetch`**, so it's unit-testable in Node without a live service. That's how
   MSG91 and Razorpay are covered.
6. **Money is paise, everywhere.** Timestamps `timestamptz`; IST only at
   display via `lib/format.ts`. Phones E.164.
7. **New migrations that need real Supabase must be guarded** so the bare
   harness no-ops (see the storage and pg_cron migrations for the pattern).
8. Every change should leave `pnpm test`, `pnpm typecheck` and `pnpm build`
   green, and the README's per-milestone manual checklist is the acceptance
   criteria for UI work.

## 10. Demo logins (after `pnpm db:seed`, needs the Supabase stack)

Phone OTP, fixed code `123456` for these numbers in `config.toml`:
Owner `+91 90000 00001` · Coach `+91 90000 00002 / …003` · Parent
`+91 90000 00010`.
