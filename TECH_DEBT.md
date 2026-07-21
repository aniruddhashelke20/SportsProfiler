# TECH_DEBT.md

Corners cut or deferred, with the milestone that should address them.

## Environment / infra
- **No Docker or Supabase CLI in the current dev machine.** The app builds and
  the RLS matrix is proven against a throwaway Postgres cluster, but the live
  auth flow (phone OTP / email) and the seed script have **not been run
  end-to-end here** — they require `pnpm db:start` (Docker) or a hosted Supabase
  project. Verified so far: migrations apply cleanly, RLS policies behave, app
  compiles + type-checks + `next build` succeeds.
- **Phone OTP needs a real SMS provider** (MSG91) in production. Local dev uses
  `config.toml [auth.sms.test_otp]` fixed codes for the demo numbers. → M3.

## Security hardening
- **Invite acceptance is token-possession only.** `accept_invite` trusts the
  unguessable token delivered to the invitee's phone; it does not verify the
  accepting user's phone matches `invites.phone`. Bind on phone once live SMS is
  in. → M3.
- ~~**`monthly_reports` update policy is academy-wide staff**, not batch-scoped
  for coaches.~~ — **Done (M4).** Migration 0025 tightens `monthly_reports_write`
  to `is_owner(academy_id) OR private.is_coach_of_student(student_id)`, and the
  `/reports` UI now surfaces the editor to coaches for their own batches' students
  (read-only for the rest). Compile stays owner-only. See DECISIONS.md #35.

## Data model gaps
- ~~**`notification_log` has no `academy_id`**~~ — **Done (M4).** Migration 0022
  adds `academy_id`; the select policy is now own-rows **or** owner-of-academy,
  and an owner INSERT policy lets server actions log sends. The payment-receipt
  path (`notifyPaymentReceived`) writes a row per SMS. See DECISIONS.md #31.
- ~~**`payments` has no authenticated write policy**~~ — **Done (M3).** Added
  `payments_insert_owner` (owner INSERT, guarded by `is_owner_of_invoice`); the
  manual cash/UPI flow uses it and the `sync_invoice_paid` trigger derives
  `invoices.status`. See DECISIONS.md #17–18.

## Product surface deferred
- ~~**Announcements are only discoverable via the owner's More tab.**~~ —
  **Done.** Coaches now have an Announcements nav tab (full page: post + read);
  parents see a read-only feed (latest 5) at the top of `/home`. Both are
  RLS-scoped. A parent-facing *dedicated* page is still unnecessary at MVP.
- ~~**PWA / offline attendance** (installable, IndexedDB queue)~~ — **Installable
  done (M5).** `public/manifest.webmanifest` + icons + a conservative same-origin
  service worker (`public/sw.js`, network-first navigations → `/offline`,
  stale-while-revalidate static, everything else passthrough) make the app
  installable and keep the shell reachable offline so the M2 IndexedDB attendance
  queue survives a full app close. See DECISIONS.md #40. Runtime offline behaviour
  still needs a Playwright test (below).
- **Student photo upload** — `student-photos` Storage bucket is declared in
  `config.toml`; upload UI + signed URLs are M2.
- **Playwright E2E** and **auth-flow integration tests** need the Supabase stack;
  only the RLS/DB layer is tested now. → M5 (E2E), M2+ (flow tests).
- **Academy switcher** cycles to the next academy on tap (no picker UI) — fine
  for the common single-academy case; a proper picker is a later polish item.

## Milestone 2
- **Offline attendance is browser-only and not automatically tested.** The
  IndexedDB queue + `online`-event sync can't run in the Node/jsdom-less test
  harness. The *server* idempotency it relies on IS tested
  (`tests/attendance.test.ts`). Needs a Playwright test with network throttling
  (offline → mark → online → assert synced). → M5.
- **Storage RLS + photo upload unverified end-to-end** here (no Supabase stack).
  Policies are written and guarded; exercise once the stack is up.
- ~~**Parent attendance calendar shows the current month only** and computes %
  over all marked sessions.~~ — **Done (M4).** A `?month=` chip nav (months with
  data + current, newest first) filters the calendar, and the % is scoped to the
  selected month. Pure `lib/attendance/summary.ts` is unit-tested. See
  DECISIONS.md #37. Still deferred: the query fetches all-time records and scopes
  in JS (fine at MVP volume); switch to a date-range fetch if history grows large.
- ~~**PWA install/manifest + service worker** still not added~~ — **Done (M5).**
  Manifest, icons and a same-origin service worker land the installable shell;
  the attendance queue now survives full app close. See DECISIONS.md #40. The
  offline *runtime* (SW cache serving `/offline`, queue replay on reconnect) is
  still only verifiable in a browser → Playwright, below.
- **No optimistic conflict handling** if two coaches mark the same batch/day
  offline simultaneously — last sync wins (acceptable; single-coach-per-batch is
  the norm). Revisit if multi-coach batches become common.

## Milestone 4
- ~~**Skill set is hard-coded** (`lib/reports/skills.ts`), not per-academy.~~ —
  **Done (M4).** Owners define the academy's rating fields at `/reports/template`
  (one template per academy, 0024 unique key); the session logger and capture
  action resolve fields from it and fall back to the default skills when none
  exists. `session_reports.template_id` is now stamped. See DECISIONS.md #33.
  Field types (`rating_5`/`text`/`tags`) are **now supported** — see DECISIONS.md
  #34. Remaining: renaming/removing a field doesn't rewrite historical
  `session_reports.data` or already-compiled `monthly_reports.stats` — old keys
  persist in past reports; and only `rating_5` values fold into the monthly skill
  averages (`text`/`tags` are per-session detail, shown on the session report but
  not aggregated). Address if academies churn their fields often. → M5.
- **Session-report capture isn't offline-tolerant.** Unlike attendance, the
  coach session-report logger writes straight through (no IndexedDB queue). Add
  it to the offline queue if coaches report rink-side without signal. → M5.
- ~~**`monthly_reports` compile/edit/publish is owner-only.**~~ — **Edit/publish
  done (M4).** Coaches now edit + publish monthly reports for their own batches'
  students (0025 batch-scopes the write policy); the `/reports` UI shows them an
  editor for those and a read-only card for the rest. **Compile stays owner-only**
  — `generate_monthly_reports` bulk-files the whole active roster, an academy-wide
  action. See DECISIONS.md #35.
- ~~**No month navigation on the reports list.**~~ — **Done (M4).** The page
  renders a `?month=` chip nav (`lib/reports/month-nav.ts`, unit-tested) and shows
  one month at a time, newest by default, for owner / coach / parent. See
  DECISIONS.md #36. Still deferred: pruning the *underlying query* (per-batch or
  older-than-N) — this is a display filter, fine at MVP volume.
- ~~**Session-report prefill is same-day only.**~~ — **Done (M5).** The logger
  keeps the preloaded fast path for today and fetches the existing
  `session_reports` row on demand for any back-dated day (RLS-scoped to the
  coach's batches), with a stale-response guard and Save disabled mid-load so a
  blank form can't overwrite a real report. See DECISIONS.md #43.
- ~~**Milestones log (`milestones_log`) has no UI.**~~ — **Done.** Staff award
  badges on the student profile; parents see them on `/home`; owner can remove.
  Verified by `tests/milestones.test.ts` (staff insert, parent read own child,
  owner-only delete). ~~`monthly_reports.milestone_ids` is still unused — a later
  slice can attach the month's badges to the compiled report.~~ — **Done (M4).**
  Migration 0026 folds the month's badge ids into `milestone_ids` during
  compile; `/reports` resolves them to titles (RLS-scoped) and renders amber
  chips on the parent/staff/editor cards. See DECISIONS.md #38. Remaining: the
  fold is idempotent like the rest of compile, so a badge awarded *after* a
  month is first compiled won't appear retroactively (recompile is a no-op by
  design) — fine while compile runs after month-end.

## Milestone 3
- ~~**Razorpay online payments not built.**~~ — **Built (M5).**
  `createPaymentLinkAction` + the signed webhook (`app/api/webhooks/razorpay`)
  land as a thin adapter over the same money model: the webhook's service-role
  `payments` upsert reuses the `sync_invoice_paid` trigger, deduped on
  `razorpay_payment_id`. Signature verify, event→payment mapping and the
  link-request shape are unit-tested (`tests/razorpay.test.ts`). See DECISIONS.md
  #42. Remaining: **live link creation + real webhook delivery** need test-mode
  keys and a public callback URL — un-exercisable here; verify against a Razorpay
  test account before go-live.
- ~~**`overdue` is computed at render, not stored.**~~ — **Done (M4).** Added
  `mark_overdue_invoices` (owner-gated, idempotent, SECURITY INVOKER — same shape
  as `generate_invoices`) which flips past-due `due` invoices to `overdue`; the
  owner triggers it from the Fees screen. Automated by a daily pg_cron job
  (`private.sweep_all_overdue`, migration 0021) that sweeps every academy at
  20:30 UTC. Render-time upgrade stays as a fallback for rows that cross their
  due date between sweeps. See DECISIONS.md #29–30. *(The pg_cron schedule is
  guarded to no-op on the bare-Postgres test harness, so the daily job itself
  isn't exercised here — verify on real Supabase.)*
- ~~**Payment notifications are best-effort console SMS**~~ — **MSG91 adapter
  done (M5).** `SMS_PROVIDER=msg91` swaps `Msg91Notifier` in behind the `Notifier`
  interface (console stays the default / misconfig fallback); the payment-receipt
  path is unchanged and now logged (0022). See DECISIONS.md #41. Remaining: the
  transport is unit-tested (wire format, phone normalisation, errors) but **live
  sends need a real authkey + DLT-registered sender/template** — un-exercisable
  here. **MSG91 WhatsApp** is a logged no-op (needs approved templates; no code
  path sends it yet). Phone-OTP still relies on Supabase's own SMS hook (item
  above), a separate config.
- ~~**Invoice generation bills the whole active roster for a period**; no
  per-batch selection, no proration.~~ — **Done (M5).** Migration 0028 adds
  optional `_batch_id` (per-batch scope) and `_prorate` (mid-month joiners
  charged for days remaining, from `enrollments.start_date`) as defaulted params,
  so the old call is unchanged. Fees form exposes a batch selector + a prorate
  checkbox. See DECISIONS.md #44. Remaining: still no *per-student* cherry-pick
  (batch granularity is the practical unit), and proration is by calendar days,
  not sessions attended.
- **Server-bundle scope hoisting is disabled** (`next.config.mjs` webpack
  override) to dodge a `date-fns-tz@3` → `date-fns@3` barrel re-export bug that
  breaks `next build` ("Cannot get final name for export 'getDefaultOptions'").
  Client bundles keep concatenation, so the cost is minor. Remove the override
  when date-fns-tz ships a fix (or on a date-fns v4 upgrade).
