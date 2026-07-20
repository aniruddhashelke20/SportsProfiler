# CreaseOS

Multi-tenant SaaS for cricket academies in India. Owners run operations,
coaches log sessions, parents follow their child's progress and pay fees.

**Stack:** Next.js 14 (App Router, TS) · Supabase (Postgres, Auth, Storage, RLS)
· Tailwind + shadcn-style UI · Razorpay (M3) · PWA (M2/M5) · pnpm · Vitest.

> Milestones 1–4 complete (Foundation · Students/batches/attendance ·
> Fees & payments · Reporting engine). Milestone 5 is underway — the app is now
> an installable PWA, SMS runs through a real MSG91 adapter, Razorpay online
> payments (payment links + signed webhook) reuse the existing money model, and
> coaches can edit back-dated session reports. What still needs a live stack
> (real MSG91/Razorpay keys, Playwright E2E for offline) is tracked in
> `DECISIONS.md` and `TECH_DEBT.md`.

## Setup

```bash
pnpm install
cp .env.example .env.local          # fill from `pnpm db:start` output
```

### Run the app against the Supabase stack (needs Docker)
```bash
pnpm db:start                       # starts local Supabase (applies migrations)
# paste anon + service_role keys into .env.local
pnpm db:seed                        # demo academy, coaches, 40 students, invoices
pnpm dev                            # http://localhost:3000
```

### Run the RLS / migration tests (no Docker needed)
Uses a throwaway Postgres cluster via the local `postgresql@18` toolchain.
```bash
PATH="/opt/homebrew/bin:$PATH" pnpm test
```

## Demo logins (after `pnpm db:seed`)
Phone OTP, code `123456` (fixed in `config.toml` for these numbers):

| Role   | Phone            |
|--------|------------------|
| Owner  | +91 90000 00001  |
| Coach  | +91 90000 00002 / …003 |
| Parent | +91 90000 00010  |

## Milestone 1 — manual test checklist

Auth & onboarding
- [ ] Visit `/` while signed out → redirected to `/login`.
- [ ] Phone tab: enter a 10-digit mobile → receive OTP (Supabase logs in local dev) → verify → land in app.
- [ ] Email tab: request magic link → open link → land in app.
- [ ] A brand-new user with no academy is sent to `/onboarding`.
- [ ] Owner onboarding wizard: academy → branch → first batch → **Create academy** → lands on `/dashboard`.

Role-aware shell
- [ ] Owner sees tabs: Dashboard · Students · Batches · Fees · More.
- [ ] Coach sees: My batches · Attendance · Reports.
- [ ] Parent sees: Home · Attendance · Reports · Fees.
- [ ] Header shows academy name + role; **Sign out** works.

Invites
- [ ] Owner → More → Staff → invite a coach by phone → an invite link is produced.
- [ ] Open the invite link while signed out → "Sign in to accept" → after login, **Accept** → user becomes a coach and lands on `/my-batches`.
- [ ] Owner/coach → Add a student (name + guardian phone) → guardian invite link produced; student appears in the list.
- [ ] Open the guardian invite → accept → parent is auto-linked and sees **only that child** on `/home`.

Tenancy / RLS (proven by `pnpm test`; spot-check in UI)
- [ ] A parent cannot see any other child (same or other academy).
- [ ] A coach sees students only in their own academy; cannot create a batch.
- [ ] An owner cannot see or write another academy's data.

Automated: `pnpm test` (migrations apply + RLS matrix incl. parent isolation).
`pnpm build` and `pnpm typecheck` are clean.

## Milestone 2 — manual test checklist

Batches (owner)
- [ ] Batches → New → set name, days (tap chips), start/end time, capacity, assign coach(es) → Create.
- [ ] Open a batch → change schedule/coaches → Save changes; the list reflects it.

Students (owner/coach)
- [ ] Students → tap a student → edit details (status, jersey, styles) → Save.
- [ ] Enroll the student into a batch; remove from a batch (owner).
- [ ] Upload a photo (camera on mobile) → avatar updates.

Attendance (coach) — the key flow
- [ ] Attendance → pick batch + date → roster shows, all Present by default.
- [ ] Tap rows to cycle Present → Absent → Late; counts update; tap Save → "Saved".
- [ ] Reload → previous marks are prefilled for that batch/date.
- [ ] **Offline:** DevTools → Network → Offline → mark + Save → "Saved offline · will sync"; go back Online → badge shows Syncing then Synced; reload confirms marks persisted (no duplicates).

Attendance (parent)
- [ ] Parent → Attendance → sees their child's month calendar with colored day dots + attendance %.
- [ ] Multiple children → chips switch between them.
- [ ] With sessions across more than one month, **month chips** appear; tapping
      one filters the calendar (URL gains `?month=YYYY-MM`) and the % + "N of M
      sessions attended this month" line rescope to that month.

Automated: `pnpm test` → passing (adds `upsert_attendance` idempotency +
scope, and the enrollment cross-tenant guard).

## Milestone 3 — manual test checklist

Fee plans (owner)
- [ ] Fees → Fee plans → create a plan (name, amount, admission fee, period) → it appears.
- [ ] Assign plan → pick a student, plan, discount, start month → the student row shows the plan.

Invoices (owner)
- [ ] Fees → set bill month + due date → **Generate invoices** → "Created N invoices".
- [ ] Press Generate again for the same month → "All students are already billed" (no dupes).
- [ ] Outstanding / Collected tiles reflect the totals; filter chips (All · Due · Paid) work.
- [ ] Open an invoice → **Record payment** (full amount) → status flips to **Paid**; payment listed.
- [ ] Partial payment leaves it Due with an Outstanding line; a second payment completing it → Paid.
- [ ] An unpaid invoice with no payments can be **Cancelled**.
- [ ] A `due` invoice past its due date shows an **Overdue** badge.

Fees (parent)
- [ ] Parent → Fees → sees only their child's invoices with status; opening one is read-only (no Record payment).

Automated: `pnpm test` → **45 passing** (adds `generate_invoices` idempotency +
owner scope, the `payment → paid` status trigger, and payment-insert RLS).

## Milestone 4 — manual test checklist

Monthly reports (owner)
- [ ] Reports → pick a month (defaults to last month) → **Compile reports** →
      "Compiled N reports"; each active student gets a draft card.
- [ ] Press Compile again for the same month → "Every active student already
      has a report for this month" (no dupes; existing edits untouched).
- [ ] A card shows attendance % with a ↑/↓ delta vs the previous month and a
      sessions / present / absent / late row.
- [ ] Add a coach's note + next focus → **Save note** → "Saved".
- [ ] **Publish** a report → badge flips to Published; **Unpublish** returns it
      to Draft.
- [ ] With more than one compiled month, a row of **month chips** appears; the
      list shows one month at a time (newest by default) and tapping a chip
      switches months (URL gains `?month=…`). Coaches and parents see it too.

Session reports (coach) — the coach's core flow
- [ ] Coach → Reports → **Log a session report**: pick batch + date + student →
      rate the five skills (1–5) + a note → **Save report** → "Saved".
- [ ] Re-select the same student (today) → the ratings + note prefill; changing
      and saving overwrites (no duplicate row).
- [ ] Owner/coach → open a student → **Coaching** card lists recent session
      reports (date, batch, skill chips, note).

Reports (coach)
- [ ] Coach → Reports → below the logger, sees the academy's compiled monthly
      report cards. There's no **Compile** (owner-only).
- [ ] For a student in the coach's **own** batch, the card is an editor: add a
      note + next focus → **Save note**, and **Publish** / **Unpublish**.
- [ ] For a student in another coach's batch, the card is **read-only** (no note
      fields, no publish) — RLS denies the write even if attempted.

Achievements (owner/coach)
- [ ] Open a student → **Achievements** → tap a suggestion or type a title →
      **Award** → the badge appears in the list.
- [ ] Owner sees a remove (✕) on each badge; a coach does not.
- [ ] Award a badge to a student, then **Compile** that badge's month → the
      report card (owner/coach editor, and the parent's once published) shows the
      badge as an amber **Achievements** chip. Badges from other months don't
      appear on it; removing the badge drops it from the card.

Reports (parent)
- [ ] Parent → Reports → sees only their child's **published** reports (drafts
      are hidden), with attendance stats, per-skill bars, and the coach's note
      and next focus. Read-only.
- [ ] After a coach logs sessions and the owner recompiles + publishes the
      month, the per-skill bars appear on the parent's report.
- [ ] Parent → Home → each child card shows their awarded achievements.

Report templates (owner) — customize the report fields
- [ ] Owner → More → **Report template** → edit the field labels / add or remove
      a field, and set each field's **type** (Rating 1–5 · Text · Tags) → **Save**
      → "Saved".
- [ ] Coach → Reports → **Log a session report**: rating fields show 1–5 buttons,
      text fields a box, tag fields a chip input (type + Enter to add).
- [ ] Recompile + publish the month → the parent's per-skill bars reflect only
      the **rating** fields; text/tags are per-session detail (not aggregated).
- [ ] **Reset to default** on the template screen → the logger reverts to the
      five built-in rating skills.

Dashboard (owner)
- [ ] Dashboard → the tiles show this month's **Collected** (from payments),
      **Outstanding** (due + overdue), **Active students**, **Attendance %**,
      **Overdue** invoice count, and **Reports published**; the month label is
      today's month. A month with no marked sessions shows "—" for attendance.

Automated: `pnpm test` → **121 passing** (adds `generate_monthly_reports`
idempotency + owner scope, compiled attendance stats + delta, the parent
"published only" read scope, session-report write/read RLS + upsert idempotency,
the skill-average fold, milestone award/read/delete scope, the compile-time fold
of the month's badges into `monthly_reports.milestone_ids`, and the owner
`dashboard_stats` rollup + owner scope).
