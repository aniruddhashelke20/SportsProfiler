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
let ovDueId: string; // academy-A, due, past due_date → should sweep to overdue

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

  // Fixtures for the overdue sweep. Only ovDue (due + past due_date) should flip;
  // the future-due, already-paid, cancelled, and cross-academy rows must not.
  const { rows: ov } = await client.query<{ id: string }>(
    `insert into invoices (academy_id, student_id, period_label, amount_paise, due_date, status) values
       ($1, $2, 'Overdue Past',      200000, '2020-01-01', 'due'),
       ($1, $3, 'Overdue Future',    200000, '2999-01-01', 'due'),
       ($1, $2, 'Overdue Paid',      200000, '2020-01-01', 'paid'),
       ($1, $3, 'Overdue Cancelled', 200000, '2020-01-01', 'cancelled'),
       ($4, $5, 'Overdue B',         200000, '2020-01-01', 'due')
     returning id`,
    [s.academyA, s.studentA1, s.studentA2, s.academyB, s.studentB1],
  );
  ovDueId = ov[0].id;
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

describe("mark_overdue_invoices RPC", () => {
  it("flips only past-due 'due' invoices and is idempotent", async () => {
    await api.asUser(s.ownerA, async () => {
      const first = await client.query<{ mark_overdue_invoices: number }>(
        "select public.mark_overdue_invoices($1) as mark_overdue_invoices",
        [s.academyA],
      );
      expect(first.rows[0].mark_overdue_invoices).toBe(1);

      // Replaying sweeps nothing new (already 'overdue', not 'due').
      const again = await client.query<{ mark_overdue_invoices: number }>(
        "select public.mark_overdue_invoices($1) as mark_overdue_invoices",
        [s.academyA],
      );
      expect(again.rows[0].mark_overdue_invoices).toBe(0);

      // The past-due invoice is now overdue; the future-due / paid / cancelled
      // and the no-due-date standing invoice are untouched.
      const { rows } = await client.query(
        `select period_label, status from invoices
         where (academy_id = $1 and period_label like 'Overdue%') or id = $2
         order by period_label`,
        [s.academyA, invoiceA1],
      );
      const byLabel = Object.fromEntries(rows.map((r) => [r.period_label, r.status]));
      expect(byLabel["Overdue Past"]).toBe("overdue");
      expect(byLabel["Overdue Future"]).toBe("due");
      expect(byLabel["Overdue Paid"]).toBe("paid");
      expect(byLabel["Overdue Cancelled"]).toBe("cancelled");
      expect(byLabel["Test Period"]).toBe("due"); // invoiceA1, no due_date
    });
  });

  it("private.sweep_all_overdue flips past-due invoices across every academy", async () => {
    // The cron entrypoint: SECURITY DEFINER, no owner gate, all academies at once.
    await client.query("begin");
    try {
      const res = await client.query<{ n: number }>("select private.sweep_all_overdue() as n");
      expect(res.rows[0].n).toBeGreaterThanOrEqual(2); // ≥ 'Overdue Past' (A) + 'Overdue B' (B)

      const { rows } = await client.query<{ period_label: string; status: string }>(
        `select period_label, status from invoices
         where period_label in ('Overdue Past', 'Overdue B', 'Overdue Future')
         order by period_label`,
      );
      const byLabel = Object.fromEntries(rows.map((r) => [r.period_label, r.status]));
      expect(byLabel["Overdue Past"]).toBe("overdue"); // academy A
      expect(byLabel["Overdue B"]).toBe("overdue"); // academy B — swept too
      expect(byLabel["Overdue Future"]).toBe("due"); // future due_date, untouched
    } finally {
      await client.query("rollback");
    }
  });

  it("denies a coach sweeping the academy", async () => {
    const res = await api.tryWriteAs(
      s.coachA,
      "select public.mark_overdue_invoices($1)",
      [s.academyA],
    );
    expect(res.ok).toBe(false);
  });

  it("denies an owner sweeping another academy (and leaves its invoice due)", async () => {
    const res = await api.tryWriteAs(
      s.ownerB,
      "select public.mark_overdue_invoices($1)",
      [s.academyA],
    );
    expect(res.ok).toBe(false);

    const rows = await api.selectAs(
      s.ownerA,
      "select status from invoices where academy_id = $1 and period_label = 'Overdue Past'",
      [s.academyA],
    );
    expect(rows[0].status).toBe("due");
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
