import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { startTestDb, type TestDb } from "../supabase/test/harness";
import { makeApi, seedScenario, type Scenario } from "./helpers";

let db: TestDb;
let client: Client;
let api: ReturnType<typeof makeApi>;
let s: Scenario;
let planA: string;
let invoiceA1: string;

beforeAll(async () => {
  db = await startTestDb();
  client = new Client({ connectionString: db.url });
  await client.connect();
  api = makeApi(client);
  s = await seedScenario(client);

  // Fee plan + assignments for both academy-A students (superuser, bypasses RLS).
  const { rows: pr } = await client.query<{ id: string }>(
    `insert into fee_plans (academy_id, name, amount_paise, period)
     values ($1, 'Monthly', 200000, 'monthly') returning id`,
    [s.academyA],
  );
  planA = pr[0].id;
  await client.query(
    `insert into student_fee_assignments (student_id, fee_plan_id, discount_paise, start_month)
     values ($1,$3,0,'2026-07-01'), ($2,$3,50000,'2026-07-01')`,
    [s.studentA1, s.studentA2, planA],
  );
  // A standing invoice for payment / RLS tests (mutations run in rolled-back txns).
  const { rows: ir } = await client.query<{ id: string }>(
    `insert into invoices (academy_id, student_id, period_label, amount_paise, status)
     values ($1, $2, 'Test Period', 200000, 'due') returning id`,
    [s.academyA, s.studentA1],
  );
  invoiceA1 = ir[0].id;
});

afterAll(async () => {
  await client?.end().catch(() => {});
  db?.stop();
});

describe("generate_invoices RPC", () => {
  it("bills every active assigned student once, applying discounts, and is idempotent", async () => {
    await api.asUser(s.ownerA, async () => {
      const first = await client.query<{ generate_invoices: number }>(
        "select public.generate_invoices($1,$2,$3,$4) as generate_invoices",
        [s.academyA, "Aug 2026", "2026-08-01", "2026-08-10"],
      );
      expect(first.rows[0].generate_invoices).toBe(2);

      // Replaying the same period creates nothing new (unique student+period).
      const again = await client.query<{ generate_invoices: number }>(
        "select public.generate_invoices($1,$2,$3,$4) as generate_invoices",
        [s.academyA, "Aug 2026", "2026-08-01", "2026-08-10"],
      );
      expect(again.rows[0].generate_invoices).toBe(0);

      const { rows } = await client.query(
        `select student_id, amount_paise from invoices
         where academy_id = $1 and period_label = 'Aug 2026' order by amount_paise`,
        [s.academyA],
      );
      expect(rows).toHaveLength(2);
      // studentA2 has a 500 discount → 2000 - 500 = 1500 (150000 paise).
      expect(rows.map((r) => Number(r.amount_paise))).toEqual([150000, 200000]);
    });
  });

  it("denies a coach billing the academy", async () => {
    const res = await api.tryWriteAs(
      s.coachA,
      "select public.generate_invoices($1,$2,$3,$4)",
      [s.academyA, "Sep 2026", "2026-09-01", "2026-09-10"],
    );
    expect(res.ok).toBe(false);
  });

  it("denies an owner billing another academy", async () => {
    const res = await api.tryWriteAs(
      s.ownerB,
      "select public.generate_invoices($1,$2,$3,$4)",
      [s.academyA, "Sep 2026", "2026-09-01", "2026-09-10"],
    );
    expect(res.ok).toBe(false);
  });
});

describe("payment → invoice status trigger", () => {
  it("flips the invoice to paid once payments cover the amount", async () => {
    await api.asUser(s.ownerA, async () => {
      await client.query(
        "insert into payments (invoice_id, amount_paise, method) values ($1, 200000, 'cash')",
        [invoiceA1],
      );
      const { rows } = await client.query("select status from invoices where id = $1", [invoiceA1]);
      expect(rows[0].status).toBe("paid");
    });
  });

  it("stays due on a partial payment, then flips paid when completed", async () => {
    await api.asUser(s.ownerA, async () => {
      await client.query(
        "insert into payments (invoice_id, amount_paise, method) values ($1, 120000, 'upi')",
        [invoiceA1],
      );
      let { rows } = await client.query("select status from invoices where id = $1", [invoiceA1]);
      expect(rows[0].status).toBe("due");

      await client.query(
        "insert into payments (invoice_id, amount_paise, method) values ($1, 80000, 'cash')",
        [invoiceA1],
      );
      ({ rows } = await client.query("select status from invoices where id = $1", [invoiceA1]));
      expect(rows[0].status).toBe("paid");
    });
  });
});

describe("payments insert RLS", () => {
  const insert = "insert into payments (invoice_id, amount_paise, method) values ($1, 200000, 'cash')";

  it("lets the academy owner record a payment", async () => {
    const res = await api.tryWriteAs(s.ownerA, insert, [invoiceA1]);
    expect(res.ok).toBe(true);
  });

  it("denies a coach recording a payment", async () => {
    const res = await api.tryWriteAs(s.coachA, insert, [invoiceA1]);
    expect(res.ok).toBe(false);
  });

  it("denies a parent recording a payment", async () => {
    const res = await api.tryWriteAs(s.parentA1, insert, [invoiceA1]);
    expect(res.ok).toBe(false);
  });

  it("denies an owner from another academy", async () => {
    const res = await api.tryWriteAs(s.ownerB, insert, [invoiceA1]);
    expect(res.ok).toBe(false);
  });
});

describe("invoice read scope", () => {
  it("lets a guardian read their child's invoice but not another child's", async () => {
    const rows = await api.selectAs(
      s.parentA1,
      "select id, student_id from invoices where id = $1",
      [invoiceA1],
    );
    expect(rows).toHaveLength(1);

    // Parent B (other academy) cannot see academy-A's invoice.
    const none = await api.selectAs(
      s.parentB1,
      "select id from invoices where id = $1",
      [invoiceA1],
    );
    expect(none).toHaveLength(0);
  });
});
