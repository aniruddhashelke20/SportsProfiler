import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { startTestDb, type TestDb } from "../supabase/test/harness";
import { makeApi, seedScenario, type Scenario } from "./helpers";

// Per-batch scope + mid-month proration for generate_invoices (0028). Bills July
// 2026 (31 days) throughout: A1 joined batchA1 on the 16th (16/31 prorated), A2
// joined batchA2 on Jun 1 (full), A3 joins batchA1 next month (Aug 10 → skipped
// under proration). All three are on a ₹2000/mo plan, no discount.
let db: TestDb;
let client: Client;
let api: ReturnType<typeof makeApi>;
let s: Scenario;
let studentA3: string;
let batchB: string;

const PLAN = 200000; // ₹2000
const A1_PRORATED = Math.round((PLAN * 16) / 31); // 103226

const bill = (label: string, opts: { batch?: string | null; prorate?: boolean } = {}) =>
  client.query<{ n: number }>(
    "select public.generate_invoices($1,$2,$3,$4,$5,$6) as n",
    [s.academyA, label, "2026-07-01", "2026-07-10", opts.batch ?? null, opts.prorate ?? false],
  );

const invoicesFor = (label: string) =>
  client.query<{ student_id: string; amount_paise: string }>(
    "select student_id, amount_paise from invoices where academy_id = $1 and period_label = $2 order by amount_paise",
    [s.academyA, label],
  );

beforeAll(async () => {
  db = await startTestDb();
  client = new Client({ connectionString: db.url });
  await client.connect();
  api = makeApi(client);
  s = await seedScenario(client);

  const plan = (
    await client.query<{ id: string }>(
      `insert into fee_plans (academy_id, name, amount_paise, period)
       values ($1, 'Monthly', $2, 'monthly') returning id`,
      [s.academyA, PLAN],
    )
  ).rows[0].id;

  studentA3 = (
    await client.query<{ id: string }>(
      `insert into students (academy_id, full_name) values ($1, 'Reyansh') returning id`,
      [s.academyA],
    )
  ).rows[0].id;

  // All three on the plan from before the billed month.
  await client.query(
    `insert into student_fee_assignments (student_id, fee_plan_id, discount_paise, start_month)
     values ($1,$4,0,'2026-06-01'), ($2,$4,0,'2026-06-01'), ($3,$4,0,'2026-06-01')`,
    [s.studentA1, s.studentA2, studentA3, plan],
  );

  // Deterministic join dates (seedScenario defaults start_date to today).
  await client.query(`update enrollments set start_date = '2026-07-16' where student_id = $1 and batch_id = $2`, [s.studentA1, s.batchA1]);
  await client.query(`update enrollments set start_date = '2026-06-01' where student_id = $1 and batch_id = $2`, [s.studentA2, s.batchA2]);
  await client.query(`insert into enrollments (student_id, batch_id, start_date) values ($1,$2,'2026-08-10')`, [studentA3, s.batchA1]);

  batchB = (
    await client.query<{ id: string }>(
      `insert into batches (academy_id, name) values ($1, 'B-U14') returning id`,
      [s.academyB],
    )
  ).rows[0].id;
});

afterAll(async () => {
  await client?.end().catch(() => {});
  db?.stop();
});

describe("generate_invoices — per-batch scope", () => {
  it("bills only the selected batch's students", async () => {
    await api.asUser(s.ownerA, async () => {
      const res = await bill("Batch A1 only", { batch: s.batchA1 });
      expect(res.rows[0].n).toBe(2); // A1 + A3 (both in batchA1); A2 is in batchA2

      const rows = (await invoicesFor("Batch A1 only")).rows;
      expect(rows.map((r) => r.student_id).sort()).toEqual([s.studentA1, studentA3].sort());
      expect(rows.every((r) => Number(r.amount_paise) === PLAN)).toBe(true); // no proration
    });
  });

  it("rejects a batch from another academy", async () => {
    const res = await api.tryWriteAs(
      s.ownerA,
      "select public.generate_invoices($1,$2,$3,$4,$5,$6)",
      [s.academyA, "Cross tenant", "2026-07-01", "2026-07-10", batchB, false],
    );
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/batch not in this academy/);
  });
});

describe("generate_invoices — proration", () => {
  it("prorates a mid-month joiner and skips a next-month joiner (academy-wide)", async () => {
    await api.asUser(s.ownerA, async () => {
      const res = await bill("Prorated July", { prorate: true });
      expect(res.rows[0].n).toBe(2); // A1 prorated + A2 full; A3 (Aug joiner) skipped

      const rows = (await invoicesFor("Prorated July")).rows;
      const byStudent = Object.fromEntries(rows.map((r) => [r.student_id, Number(r.amount_paise)]));
      expect(byStudent[s.studentA1]).toBe(A1_PRORATED); // 103226
      expect(byStudent[s.studentA2]).toBe(PLAN); // joined before the month → full
      expect(byStudent[studentA3]).toBeUndefined(); // no ₹0 invoice for a future joiner
    });
  });

  it("prorates within a batch scope", async () => {
    await api.asUser(s.ownerA, async () => {
      const res = await bill("Prorated batchA1", { batch: s.batchA1, prorate: true });
      expect(res.rows[0].n).toBe(1); // A1 prorated; A3 skipped

      const rows = (await invoicesFor("Prorated batchA1")).rows;
      expect(rows).toHaveLength(1);
      expect(Number(rows[0].amount_paise)).toBe(A1_PRORATED);
    });
  });

  it("bills the full amount when proration is off (regression)", async () => {
    await api.asUser(s.ownerA, async () => {
      const res = await bill("Full July");
      expect(res.rows[0].n).toBe(3); // everyone, full amount, no skip
      const rows = (await invoicesFor("Full July")).rows;
      expect(rows.every((r) => Number(r.amount_paise) === PLAN)).toBe(true);
    });
  });
});
