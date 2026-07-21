# DECISIONS.md

Architectural decisions for CreaseOS, newest first within each milestone.

## Milestone 1 — Foundation

1. **Full schema created up front; UI built milestone-by-milestone.**
   Priority #1 is a correct multi-tenant data model, and the RLS policy matrix
   spans tables whose UI comes later (attendance, reports, fees). So all 25
   tables + their RLS policies exist now; only M1 screens are built. Post-MVP
   tables (`assessments`, `assessment_results`) are schema-only.

2. **Added an `invites` table** (not in the original schema list). Required by
   the M1 invite flows. Carries an unguessable token, target role, and (for
   guardian invites) the `student_id` + `guardian_id` to auto-link on accept.

3. **Tenancy bootstrapping via `SECURITY DEFINER` RPCs**
   (`create_academy_with_owner`, `invite_coach`, `add_student_with_guardian`,
   `accept_invite`, `get_invite`). Creating an academy plus the caller's owner
   role — before any role exists — can't be expressed as a plain RLS insert.
   Each RPC validates `auth.uid()` and runs its own authorization.

4. **RLS helpers live in a `private` schema, `SECURITY DEFINER` + `STABLE`.**
   Policies call helpers (`is_owner`, `is_staff`, `is_coach_of_batch`,
   `is_guardian_of_student`, derivation helpers keyed by batch/student/session/
   invoice, …) instead of sub-querying the protected table. This is what
   prevents policy recursion and lets a policy read scope tables (`user_roles`,
   `batch_coaches`, `guardian_students`) that are themselves RLS-protected. The
   `private` schema is not exposed via PostgREST (`config.toml api.schemas`).

5. **Coaches add students through the `add_student_with_guardian` RPC, not a
   table-level INSERT grant.** The strict policy matrix makes `students`
   read-only for coaches; the product flow needs "owner/coach adds student". We
   reconcile by keeping the table grant owner-only and letting staff (owner +
   coach) create students through the vetted RPC.

6. **Money = integer paise, all timestamps `timestamptz`.** Enforced at the
   column level on every table now, even where UI is later. `Asia/Kolkata` is
   applied only at the display layer (`lib/format.ts`).

7. **Roles resolved from `user_roles`, never JWT claims** (per spec). A user may
   hold roles in multiple academies; the active academy is a cookie, and the
   highest-ranked role (owner > coach > parent) in that academy drives the shell.

8. **Auth = phone OTP + email magic link via Supabase**, using `@supabase/ssr`
   (cookie-based sessions, middleware refresh). Phone numbers stored/sent E.164
   (`+91…`).

9. **Notifications behind a `Notifier` interface** (`lib/notify.ts`). M1 ships a
   console adapter; M3 adds MSG91 / WhatsApp behind the same interface.

10. **Self-contained Postgres test harness** (`supabase/test/`). Spins up a
    throwaway cluster via `initdb`/`pg_ctl`, applies an `auth` shim + every
    migration, and runs the RLS matrix as `role authenticated` with simulated
    `auth.uid()`. No Docker or Supabase CLI needed to prove tenancy.

11. **i18n dictionary from day one** (`lib/i18n/`). Ship English; `hi` falls
    back to `en` until the Hindi dictionary lands. All copy is sentence case.

## Milestone 2 — Students, batches, attendance

12. **Attendance saves go through an idempotent `upsert_attendance` RPC**
    (`SECURITY INVOKER`, so RLS still enforces coach/owner scope). Upserting on
    the natural keys (`batch_id, session_date` and `session_id, student_id`)
    makes a Save safe to replay — essential for the offline queue. Verified by
    tests (replay leaves one record, last write wins; unassigned coach denied).

13. **Offline-tolerant attendance via IndexedDB** (`lib/offline/queue.ts`). A
    Save while offline is written to IndexedDB and replayed on the `online`
    event (and on mount). The UI shows Offline / Syncing / Synced status. The
    idempotent RPC guarantees no double-marking on reconnect. *(Browser-only;
    not covered by the Node test harness — see TECH_DEBT.)*

14. **Attendance UX**: full roster defaults to Present; each row is one big tap
    target cycling Present → Absent → Late; a single sticky Save. Optimised for
    ~25 students in seconds on a phone.

15. **Student photos in a private Storage bucket** at path
    `{academy_id}/{student_id}/<file>`, with Storage RLS (staff write, parent
    read own child). The storage migration is guarded (`to_regclass`) so it is a
    no-op on the bare-Postgres test harness and applies on real Supabase. Photos
    are served via short-lived signed URLs.

16. **Enrollment tenant guard (migration 0016).** Tightened `enrollments`
    write policy to require ownership of BOTH the student and the batch, so a
    student can never be enrolled into another academy's batch even with a known
    batch id. Verified by cross-tenant tests.

## Milestone 3 — Fees & payments

17. **`invoices.status` is derived from `payments`, never set by hand on the
    money path.** An `AFTER INSERT` trigger (`private.sync_invoice_paid`,
    migration 0017) flips an invoice to `paid` the instant its payments cover
    `amount_paise`. Manual cash/UPI (owner) and online Razorpay (service-role
    webhook) both insert a `payments` row and reuse the same trigger — one
    source of truth for "is this paid". Cancelled invoices are never resurrected.

18. **Manual payments via an owner INSERT policy on `payments`**
    (`payments_insert_owner`, guarded by `private.is_owner_of_invoice`), not an
    RPC. The insert is a plain, RLS-gated write; the paid-status logic lives in
    the trigger, so cash and webhook paths converge. Closes the M3 item in
    TECH_DEBT. Verified: owner can insert; coach/parent/cross-tenant owner denied.

19. **Idempotent invoice generation** (`public.generate_invoices`, SECURITY
    INVOKER). A `unique (student_id, period_label)` constraint plus
    `on conflict do nothing` makes "Generate invoices" for a month safe to press
    twice — it only bills students not yet billed for that period. Each student
    is billed from their **most recent** fee assignment effective on/before the
    billed month (lateral `order by start_month desc limit 1`), amount =
    `plan.amount − discount` (floored at 0). SECURITY INVOKER keeps the owner's
    RLS in force over every table it reads and the invoices it writes.

20. **`overdue` is a display state, not stored.** A `due` invoice past its
    `due_date` renders as overdue in the UI; no cron flips the column in M3.
    A scheduled `due → overdue` sweep lands with the reporting engine (M4).

21. **Razorpay online payments deferred within M3.** Payment-link creation +
    the signed webhook need live keys and a public callback URL that this
    environment can't exercise end-to-end. The schema
    (`invoices.razorpay_payment_link_id`, `payments.razorpay_payment_id unique`)
    and the paid-status trigger are already webhook-shaped, so the online path is
    a thin adapter over the same money model. Cash/UPI is fully built + tested.

## Milestone 4 — Reporting engine

22. **Monthly reports are auto-compiled from attendance, then published by
    hand.** `public.generate_monthly_reports(_academy, _month)` (SECURITY
    INVOKER, owner-gated — same shape as `generate_invoices`) files a `draft`
    `monthly_reports` row per active student, with attendance stats baked into
    `stats` jsonb. It's idempotent: the existing `unique (student_id, month)` key
    + `on conflict do nothing` means a second "Compile" for a month only adds
    students not yet compiled and **never clobbers** an owner's edits or a
    published report. The owner reviews, adds a note + next focus, and publishes.

23. **Stats today = attendance only.** `stats` carries `sessions`, the
    present/absent/late/excused breakdown, `attendance_pct` ((present+late)÷
    sessions — "attended" matches the parent calendar), and `prev_attendance_pct`
    / `delta_pct` vs the previous month (null when there's no prior data). The
    schema reserves room for per-skill averages / avg effort; those fill in once
    the coach session-report UI (`session_reports`) lands — see TECH_DEBT.

24. **Publishing is the parent-visibility gate.** The `monthly_reports` RLS
    already scopes parents to `status = 'published'`; the owner's Publish /
    Unpublish toggle simply flips `status` + `published_at`. Drafts stay
    staff-only. Parents get a read-only stats + note view of their child(ren).

25. **Session reports are idempotent per (batch, student, day).** Migration 0019
    adds `unique (batch_id, student_id, session_date)` on `session_reports`, so a
    coach saving a student's session report is an `on conflict do update` upsert
    (re-save overwrites, never duplicates) — the same natural-key discipline as
    attendance. The write goes through the plain table (RLS already gates it to a
    coach of the batch writing their own row, or the batch owner); the action
    stamps `coach_user_id = auth.uid()` so the coach RLS predicate holds.

26. **A fixed skill set for now; templates are the later customization path.**
    `lib/reports/skills.ts` defines five 1–5 skills (batting, bowling, fielding,
    fitness, attitude) stored in `session_reports.data` by key. The action
    filters to these known keys before writing jsonb. The
    `session_report_templates` table stays reserved so a later slice can let
    owners define per-academy fields; shipping a sensible default set first
    avoids blocking the coach capture flow on a template-CRUD UI.

27. **Monthly compile folds session-report skill averages into `stats.skills`.**
    `generate_monthly_reports` now averages each numeric key in the month's
    `session_reports.data` per student (`jsonb_each` + `jsonb_object_agg`,
    rounded to 1 decimal) and adds `sessions_rated`. Attendance stats are
    unchanged. Because parents read the same `stats`, publishing a monthly report
    surfaces the skill bars to parents automatically. Coaches see all academy
    monthly reports read-only; parents see per-skill bars only on published ones.

28. **Achievement badges (`milestones_log`) are plain RLS-gated writes, no RPC.**
    Any academy staff (owner or coach) awards a badge (`milestones_insert` =
    `is_staff`); only the owner can remove one (`milestones_delete` = `is_owner`).
    The action stamps `awarded_by = auth.uid()` and `academy_id` from the active
    academy. Badges are awarded on the student profile and read by parents on
    `/home` — unlike monthly reports there's no publish gate, since a badge is an
    unconditional positive. A coach's DELETE simply affects zero rows (the USING
    clause filters it) rather than erroring — verified by tests.

29. **`overdue` is now a persisted status, swept on demand.** Migration 0020 adds
    `public.mark_overdue_invoices(_academy)` — SECURITY INVOKER, owner-gated, and
    idempotent, exactly like `generate_invoices` (#19): it flips every `due`
    invoice with a past `due_date` to `overdue` and returns the count; a second
    run sweeps nothing. This supersedes #20's "display state, not stored" for M4:
    a real status lets the Fees list filter and the Outstanding tile (now counting
    `due` + `overdue`) stay correct after a sweep. The owner triggers it from the
    Fees screen; a daily cron is the only piece left. The render-time `due →
    overdue` upgrade stays as a fallback for invoices that pass their due date
    between sweeps. Verified: only past-due `due` rows flip (future-due, paid,
    cancelled, and no-due-date rows untouched); coach and cross-academy owner denied.

30. **The overdue sweep runs daily via pg_cron.** Migration 0021 adds
    `private.sweep_all_overdue()` — SECURITY DEFINER, *no* owner gate — the system
    counterpart to #29's per-academy RPC: it flips past-due `due` invoices across
    **every** academy in one pass, so a scheduled job needs no owner session. It's
    not granted to `authenticated` (the UI keeps calling the owner-gated
    `mark_overdue_invoices`); only the cron job / service role runs it. The
    schedule (`overdue-sweep-daily`, 20:30 UTC ≈ 02:00 IST) is created in the same
    migration, guarded on `pg_available_extensions` so it creates the extension +
    job on real Supabase but no-ops on the bare-Postgres harness (same discipline
    as the storage migration #15). Verified in tests by calling
    `sweep_all_overdue()` directly (flips past-due rows in both academies at once);
    the pg_cron timer itself is only exercisable on real Supabase.

31. **`notification_log` is academy-scoped, so owners can audit sends.** Migration
    0022 adds `academy_id`. The select policy becomes own-rows (`user_id =
    auth.uid()`, e.g. a parent's receipts) **or** owner-of-academy, and a new
    owner INSERT policy (`is_owner(academy_id)`) lets a server action log a send;
    the service-role webhook path still bypasses RLS. The payment-receipt helper
    (`notifyPaymentReceived`) now writes one `sms` row per guardian alongside the
    (still console-adapter) send — closing the "no log write" gap while the real
    MSG91 transport stays deferred. Verified: owner reads all academy rows, a
    parent reads only their own, coach and cross-academy owner read/insert denied,
    and an `academy_id`-null insert is rejected by the owner policy.

32. **Announcements ship as plain RLS-gated writes over the existing 0009 table.**
    The table + read/write policies existed since M1 (schema-first, #1) with no app
    surface; M4 adds the action + UI. Staff (owner or coach) post academy-wide
    (`batch_id` null) or batch-scoped announcements; owner-only edit/delete — the
    same staff-write / owner-manage shape as milestones (#28). Reads follow the
    0013 policy: staff see all academy posts, any member sees academy-wide ones,
    guardians see their own batch's. Migration 0023 tightens the insert policy with
    `private.batch_in_academy` so a staff member can't attach their post to another
    academy's batch (the cross-tenant class the enrollment guard #16 closed).
    Verified by tests: read scoping per role/batch, staff insert, cross-tenant
    batch insert denied, owner-only delete (a coach's delete affects zero rows).

33. **Per-academy report templates realise the field customization reserved in
    #26.** One template per academy (migration 0024 adds `unique (academy_id)`,
    so the owner save is a clean `on conflict do update` upsert). The owner edits
    the rating fields at `/reports/template`; the session logger and
    `saveSessionReportAction` both resolve the fields via
    `resolveRatingFields(template.fields)`, falling back to the default `SKILLS`
    when no template exists — so nothing breaks for academies that never touch it.
    The action still filters written jsonb to the resolved keys (the #26 safety
    property), now template-driven instead of hard-coded, and stamps
    `session_reports.template_id`. The monthly fold (#27) already averaged
    arbitrary numeric keys, so custom skills reach parents with no change there —
    proven end-to-end by a test that folds a non-default key (`agility`) into
    `stats.skills`. Template RLS was already correct (0013: staff read, owner
    write); tests cover it plus the unique constraint. Vitest gained an `@/` alias
    (mirroring tsconfig) so the pure resolver is unit-tested alongside the RLS.

34. **Template fields are typed (`rating_5` / `text` / `tags`), closing the
    "only rating_5" gap in #33.** Each field carries a `type`; the owner picks it
    per row at `/reports/template`. `resolveFields` (renamed from
    `resolveRatingFields`) defaults a missing/unknown type to `rating_5`, so
    pre-field-types templates keep working untouched. The session logger renders
    one control per type (1–5 buttons / textarea / chip input) and
    `saveSessionReportAction` cleans each captured value with `cleanFieldValue`
    before writing jsonb — the type-aware evolution of the #26/#33 "only defined
    keys" safety property: out-of-range ratings, empty text, and non-string tags
    are dropped. Crucially the monthly fold needs **no** change: it already
    filters to numeric jsonb values (0019, `jsonb_typeof = 'number'`), so `text`
    and `tags` are per-session detail that never enters `stats.skills` — proven by
    a test that compiles a mixed-type report and asserts only the rating folds.
    No migration: `session_report_templates.fields` and `session_reports.data` are
    schema-less jsonb, and the value bounds live in `cleanFieldValue`.

35. **Coaches author monthly reports for their own batches' students; the owner
    stays academy-wide.** The write path was already RLS-gated but academy-wide
    (`is_staff` = owner OR *any* coach), with the UI gating edit/publish to owners
    only. Migration 0025 tightens `monthly_reports_write` to `is_owner(academy_id)
    OR private.is_coach_of_student(student_id)` — a new definer helper true when
    the caller coaches a batch the student is **actively** enrolled in (mirroring
    the coach's session-report roster). The save/publish actions were already
    plain RLS-gated updates keyed by report id, so **no action change** was
    needed; `/reports` now renders the (generic) `ReportEditor` for each report a
    coach may author (student ∈ their roster) and a read-only card for the rest —
    the owner still edits every report. Compile stays owner-only
    (`generate_monthly_reports`), and read scope is unchanged (all staff read the
    academy's reports; parents read their child's published). This resolves the
    Security-hardening item deferred since #22/#24. Verified: a coach edits +
    publishes their student's report but writing another batch's student affects
    **zero rows without erroring** (RLS `USING` filters it, the milestones-#28
    pattern); the other batch's coach and the owner succeed; parent and
    cross-academy owner are denied.

36. **The reports list is filtered to one month via a `?month=` chip nav, not
    paginated.** As compiled months accumulate the flat newest-first list grew
    unwieldy. The page now renders a chip per compiled month (a `Link` to
    `/reports?month=YYYY-MM-01`) and shows only the selected month, defaulting to
    the most recent. It stays a **server component** — selection is a URL param,
    not client state — so it needs no `"use client"` and works for owner, coach
    (with the #35 per-report editor/read-only split preserved) and parent alike.
    The selection rules live in a pure `lib/reports/month-nav.ts` (`monthsOf`,
    `resolveMonth`), unit-tested without the DB harness; the nav hides itself when
    there's 0–1 month. Full-month ISO strings (`2026-07-01`) are the chip value
    and the filter key, so no format juggling. Per-batch/older-than-N pruning of
    the underlying query stays deferred (TECH_DEBT) — this is a display filter.

37. **The parent attendance calendar gains month navigation and a month-scoped
    %.** It previously rendered the current month only and computed the % over
    *all-time* marked sessions — misleading as history accumulates. Now a chip nav
    (months with data plus the current month, newest first) filters the calendar,
    and the headline % is scoped to the selected month ("N of M sessions attended
    this month"). "Attended" stays present-or-late, matching the monthly report
    (#23) and the calendar dots. Like the reports nav (#36) it's a URL param
    (`?student=…&month=YYYY-MM`) on a server component — the month chips carry the
    active student so switching months keeps the child. The month-scoping rules
    live in a pure `lib/attendance/summary.ts` (`attendanceMonths`,
    `monthSummary`), unit-tested without the DB. The still-all-time query (a
    parent's child has little history) is fine at MVP volume; a date-range fetch
    is deferred.

38. **The month's achievement badges are folded into the compiled report,
    finally using `monthly_reports.milestone_ids` (reserved since 0007, #28).**
    Migration 0026 extends `generate_monthly_reports` (last defined with the
    skill fold in #27) with a `badges` CTE that aggregates, per student, the ids
    of every `milestones_log` row awarded within the report's month
    (`awarded_on ∈ [month, next)`), stored in `milestone_ids` in award order.
    **Ids, not titles**, are stored: the `/reports` page resolves them to titles
    via one RLS-scoped `milestones_log` lookup over the visible reports (staff →
    academy, parent → own child — the same scope as the reports), so a badge the
    owner later removes drops off the report too, and a published report surfaces
    the month's achievements to the parent alongside the attendance/skill stats.
    A shared presentational `ReportBadges` renders the amber chips on the parent
    view, the staff read-only card, and the owner/coach editor. Idempotency is
    unchanged (`on conflict do nothing`): a re-compile never rewrites an existing
    report, so a badge awarded *after* the first compile won't appear
    retroactively — compiling after the month ends (the default flow) captures
    every badge. Verified: a test awards two July badges + one June badge, then
    asserts only the July pair lands in `milestone_ids` in award order.

39. **The owner dashboard is one rollup RPC, not a stub.** The dashboard showed
    only student/batch/coach counts. Migration 0027 adds
    `public.dashboard_stats(_academy, _month)` — SECURITY INVOKER (the owner's
    RLS stays in force over every table it reads) and owner-gated, the same shape
    as `generate_invoices` (#19) / `generate_monthly_reports` (#22) — returning
    one jsonb so the page makes a single round trip: `collected_paise` (payments
    with `paid_at` in the IST month — a truer "this month" than the Fees tile's
    all-time paid sum), `outstanding_paise` (full amount of `due` + `overdue`
    invoices, matching the Fees screen and #17's partial-payment rule),
    `overdue_count`, `active_students`, month attendance % ((present+late)/
    sessions academy-wide, null when no sessions — "attended" per #23/#37), and
    `reports_published` (the month's published monthly_reports). The page passes
    the current IST month (`yyyy-MM-01`) and renders six stat tiles + the quick
    actions. Verified: an owner reads the correct rollup (money split across
    due/overdue/paid, 3/4 attendance = 75%, published counted but draft excluded),
    a no-session month yields a null pct, and a coach / cross-academy owner are
    denied.

## Milestone 5 — PWA, comms & online payments

40. **The PWA ships as a hand-written manifest + a conservative service worker,
    no `next-pwa` dependency.** `public/manifest.webmanifest` (linked via the
    root-layout `metadata.manifest`) plus real PNG icons (192/512/maskable +
    apple-touch, generated from a green cricket-ball mark) make CreaseOS
    installable. `public/sw.js` is deliberately narrow: it only touches
    **same-origin GET** requests — navigations are network-first with an
    `/offline` fallback, `/_next/static` + icons are stale-while-revalidate, and
    **everything else passes straight through**. That last rule is the safety
    property: Supabase API/auth is cross-origin and every mutation is a POST, so
    the SW never serves stale data or a stale session — it only keeps the shell
    reachable so the existing IndexedDB attendance queue (M2) survives a full app
    close. Registration (`components/pwa/register-sw.tsx`) runs in the browser on
    `load`, **production only**, so dev HMR is untouched. `/offline` and `/sw.js`
    are added to the middleware's public prefixes (auth-free, like `/login`); the
    manifest + image assets were already excluded from the middleware matcher.
    The runtime offline behaviour needs a browser to exercise — deferred to the
    Playwright suite (TECH_DEBT, M5); `next build` proves the assets + `/offline`
    route compile and prerender.

41. **MSG91 is the real SMS transport behind the `Notifier` interface; console
    stays the default.** `resolveNotifier()` switches on `SMS_PROVIDER` — `msg91`
    constructs `Msg91Notifier` from `MSG91_AUTH_KEY` / `MSG91_SENDER_ID` /
    `MSG91_ROUTE` (route `4` = transactional), anything else (incl. missing keys)
    falls back to the console adapter, so a half-configured prod degrades loudly
    rather than crashing every send. The adapter posts MSG91's v2 `sendsms`
    endpoint. The pure request-building (`buildMsg91Sms`) and phone
    normalisation (`normalizeIndianMobile`: `+91 90000 00001` → `919000000001`,
    trunk-0 strip, bare-10-digit → `91`-prefixed) live in `lib/notify/msg91.ts`
    with **no `server-only` guard** and an **injectable `fetch`**, so they're
    unit-tested in Node (request shape, auth header, normalisation, error
    surfacing) without a live gateway — the server-only `notify` singleton stays
    in `lib/notify/index.ts` (the `@/lib/notify` import path is unchanged; it now
    resolves to the directory index). WhatsApp is a logged no-op: MSG91 WhatsApp
    needs approved templates (not free-form) and no code path sends it yet —
    deferred (TECH_DEBT). Real end-to-end sends need a live authkey + DLT
    template registration, un-exercisable here; the unit tests prove the wire
    format the gateway will receive.

42. **Razorpay online payments are a thin adapter over the existing money
    model, not a parallel path.** The schema was webhook-shaped since 0006
    (`invoices.razorpay_payment_link_id`, `payments.razorpay_payment_id` unique,
    `raw_webhook`); M5 wires it up. `createPaymentLinkAction` (owner, RLS-gated
    invoice read/update) mints a Razorpay Payment Link for the invoice's
    *outstanding* amount, stamps `razorpay_payment_link_id`, and returns the
    `short_url` for the owner to share — both `reference_id` and
    `notes.invoice_id` carry our invoice id so either webhook event maps back.
    The webhook (`app/api/webhooks/razorpay`, Node runtime for `node:crypto`,
    public in middleware) verifies the `X-Razorpay-Signature` HMAC over the
    **raw** body, then does a service-role `upsert` into `payments`
    (`onConflict: razorpay_payment_id, ignoreDuplicates`) — so the **exact same**
    `payments_sync_invoice` trigger (#18/0017) that settles a cash payment
    settles an online one, and Razorpay's retries are idempotent. It answers 200
    on any well-formed event (incl. dupes/ignored) so retries stop; only a bad
    signature/body is a 4xx, a real DB error a 500 (retry). The pure pieces —
    `verifyWebhookSignature`, `extractPaymentFromWebhook`,
    `buildPaymentLinkRequest` — and an injectable-`fetch` `createPaymentLink`
    live in `lib/payments/razorpay.ts` (no `server-only`) and are unit-tested:
    signature accept/forge/tamper, event→payment mapping for both
    `payment_link.paid` and `payment.captured`, Basic-auth + reference_id wiring,
    and success/error surfacing. Live link creation + real webhook delivery need
    test-mode keys and a public callback URL — un-exercisable here; the tests
    prove the wire format and the idempotent settle path. Cash/UPI (#17–18) is
    untouched.

43. **Back-dated session reports prefill via an on-demand fetch.** The logger
    previously only prefilled `today` (the reports page preloads today's rows),
    so editing a past day started blank and *overwrote* the existing report on
    save. `loadExisting` now keeps the preloaded fast path for today and, for any
    other date, fetches the `session_reports` row for the (batch, student, date)
    with the browser client — RLS scopes the read to the coach's own batches,
    the same policy as the write. A monotonic `loadReq` ref discards a stale
    fetch if the coach reselects mid-flight, and Save is disabled while a load is
    in flight so a blank form can't clobber a real report before it arrives. No
    schema/action change — the write was always an idempotent upsert on
    `(batch_id, student_id, session_date)` (#25); this just seeds the form
    correctly for back-dated edits.

44. **Invoice generation gains optional per-batch scope + mid-month proration,
    without breaking the old call.** Migration 0028 replaces the 4-arg
    `generate_invoices` (#19/0017) with two **defaulted** params — `_batch_id`
    (null = whole active roster, unchanged; else only students with an active
    enrollment in that batch, validated to belong to the academy) and `_prorate`
    (default false). Because the new params default, every existing caller and
    the 4-arg tests keep working untouched. Proration source is
    `enrollments.start_date`: a student whose relevant active enrollment starts
    inside the billed month is charged `round(full × billed_days ÷
    days_in_month)` (billed_days = month_end − start + 1), a next-month joiner is
    **skipped** (no ₹0 invoice), and anyone who joined before the month — or has
    no enrollment to prorate from — is billed in full. Academy-wide proration
    uses the *earliest* active enrollment (the academy join date); batch-scoped
    uses that batch's enrollment. `_prorate=false` is byte-for-byte the old
    behaviour (still files ₹0 invoices for a free plan, still bills future
    joiners). Owner gate + `on conflict (student_id, period_label) do nothing`
    idempotency are unchanged; the SECURITY INVOKER shape keeps the owner's RLS
    in force. The Fees form gains a batch selector (hidden when the academy has
    no batches) and a "Prorate mid-month joiners" checkbox. Verified: per-batch
    bills only that batch's students (full when prorate off), a cross-academy
    batch id raises, academy-wide proration yields 16/31 for a 16th-of-July
    joiner + full for an earlier one + skip for an August joiner, batch-scoped
    proration matches, and prorate-off bills everyone in full (regression).
