import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { startTestDb, type TestDb } from "../supabase/test/harness";
import { makeApi, seedScenario, type Scenario } from "./helpers";

let db: TestDb;
let client: Client;
let api: ReturnType<typeof makeApi>;
let s: Scenario;

const JUL = "2026-07-01";

/** Mark one session for a student on a date with a given status (superuser). */
async function mark(batchId: string, studentId: string, date: string, status: string) {
  const { rows } = await client.query<{ id: string }>(
    `insert into attendance_sessions (batch_id, session_date) values ($1, $2)
     on conflict (batch_id, session_date) do update set session_date = excluded.session_date
     returning id`,
    [batchId, date],
  );
  await client.query(
    `insert into attendance_records (attendance_session_id, student_id, status) values ($1, $2, $3)
     on conflict (attendance_session_id, student_id) do update set status = excluded.status`,
    [rows[0].id, studentId, status],
  );
}

/** Insert an invoice, returning its id (superuser). */
async function invoice(studentId: string, amount: number, status: string, period = "Jul 2026") {
  const { rows } = await client.query<{ id: string }>(
    `insert into invoices (academy_id, student_id, period_label, amount_paise, status, due_date)
     values ($1, $2, $3, $4, $5, '2026-07-10') returning id`,
    [s.academyA, studentId, period, amount, status],
  );
  return rows[0].id;
}

beforeAll(async () => {
  db = await startTestDb();
  client = new Client({ connectionString: db.url });
  await client.connect();
  api = makeApi(client);
  s = await seedScenario(client);

  // Fees: ₹1,000 due + ₹500 overdue outstanding; a ₹2,000 paid invoice with a
  // payment received on 10 Jul IST → collected this month.
  await invoice(s.studentA1, 100000, "due");
  await invoice(s.studentA2, 50000, "overdue");
  const paid = await invoice(s.studentA1, 200000, "paid", "Jun 2026");
  await client.query(
    `insert into payments (invoice_id, amount_paise, method, paid_at)
     values ($1, 200000, 'cash', '2026-07-10 12:00:00+05:30')`,
    [paid],
  );

  // Attendance in July: 3 present + 1 absent → 3/4 attended = 75%.
  await mark(s.batchA1, s.studentA1, "2026-07-02", "present");
  await mark(s.batchA1, s.studentA1, "2026-07-04", "present");
  await mark(s.batchA1, s.studentA1, "2026-07-09", "present");
  await mark(s.batchA1, s.studentA1, "2026-07-11", "absent");

  // One published July report (a second, draft, must not count).
  await client.query(
    `insert into monthly_reports (academy_id, student_id, month, stats, status) values
       ($1, $2, $3, '{}'::jsonb, 'published'),
       ($1, $4, $3, '{}'::jsonb, 'draft')`,
    [s.academyA, s.studentA1, JUL, s.studentA2],
  );
});

afterAll(async () => {
  await client?.end().catch(() => {});
  db?.stop();
});

describe("dashboard_stats RPC", () => {
  it("rolls up money, attendance, students and published reports for the month", async () => {
    await api.asUser(s.ownerA, async () => {
      const { rows } = await client.query<{ dashboard_stats: Record<string, unknown> }>(
        "select public.dashboard_stats($1, $2) as dashboard_stats",
        [s.academyA, JUL],
      );
      const d = rows[0].dashboard_stats as {
        active_students: number;
        collected_paise: number;
        outstanding_paise: number;
        overdue_count: number;
        attendance: { sessions: number; attended: number; pct: number };
        reports_published: number;
      };
      expect(d.active_students).toBe(2); // Aarav + Vivaan
      expect(d.collected_paise).toBe(200000); // the July payment
      expect(d.outstanding_paise).toBe(150000); // due 100000 + overdue 50000
      expect(d.overdue_count).toBe(1);
      expect(d.attendance).toEqual({ sessions: 4, attended: 3, pct: 75 });
      expect(d.reports_published).toBe(1); // the draft is excluded
    });
  });

  it("returns a null attendance pct for a month with no marked sessions", async () => {
    await api.asUser(s.ownerA, async () => {
      const { rows } = await client.query<{ dashboard_stats: { attendance: { pct: number | null } } }>(
        "select public.dashboard_stats($1, '2026-09-01') as dashboard_stats",
        [s.academyA],
      );
      expect(rows[0].dashboard_stats.attendance.pct).toBeNull();
    });
  });

  it("denies a coach and a cross-academy owner", async () => {
    expect(
      (await api.tryWriteAs(s.coachA, "select public.dashboard_stats($1, $2)", [s.academyA, JUL])).ok,
    ).toBe(false);
    expect(
      (await api.tryWriteAs(s.ownerB, "select public.dashboard_stats($1, $2)", [s.academyA, JUL])).ok,
    ).toBe(false);
  });
});
