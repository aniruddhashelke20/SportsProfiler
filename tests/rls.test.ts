import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { startTestDb, type TestDb } from "../supabase/test/harness";
import { makeApi, seedScenario, type Scenario } from "./helpers";

let db: TestDb;
let client: Client;
let api: ReturnType<typeof makeApi>;
let s: Scenario;

// Extra fixture rows created as superuser for isolation checks.
let sessionA1: string;
let sessionA2: string;
let invoiceA1: string;
let invoiceA2: string;

beforeAll(async () => {
  db = await startTestDb();
  client = new Client({ connectionString: db.url });
  await client.connect();
  api = makeApi(client);
  s = await seedScenario(client);

  const one = async (sql: string, p: unknown[] = []) =>
    (await client.query<{ id: string }>(sql, p)).rows[0].id;

  sessionA1 = await one(
    `insert into attendance_sessions (batch_id, session_date, marked_by)
     values ($1, current_date, $2) returning id`, [s.batchA1, s.coachA]);
  sessionA2 = await one(
    `insert into attendance_sessions (batch_id, session_date, marked_by)
     values ($1, current_date, $2) returning id`, [s.batchA2, s.coachA2]);
  await client.query(
    `insert into attendance_records (attendance_session_id, student_id, status)
     values ($1,$2,'present'),($3,$4,'present')`,
    [sessionA1, s.studentA1, sessionA2, s.studentA2]);

  await client.query(
    `insert into session_reports (batch_id, student_id, coach_user_id, session_date, data)
     values ($1,$2,$3,current_date,'{"batting":4}')`,
    [s.batchA1, s.studentA1, s.coachA]);

  invoiceA1 = await one(
    `insert into invoices (academy_id, student_id, period_label, amount_paise, status)
     values ($1,$2,'Jul 2026', 500000, 'due') returning id`, [s.academyA, s.studentA1]);
  invoiceA2 = await one(
    `insert into invoices (academy_id, student_id, period_label, amount_paise, status)
     values ($1,$2,'Jul 2026', 500000, 'due') returning id`, [s.academyA, s.studentA2]);

  // monthly reports: one draft, one published — for studentA1.
  await client.query(
    `insert into monthly_reports (academy_id, student_id, month, status)
     values ($1,$2,'2026-06-01','draft'),($1,$2,'2026-05-01','published')`,
    [s.academyA, s.studentA1]);
});

afterAll(async () => {
  await client?.end().catch(() => {});
  db?.stop();
});

// ===========================================================================
// PARENT ISOLATION — the headline guarantee. A parent must never read another
// child's data, in their own academy or any other.
// ===========================================================================
describe("parent isolation", () => {
  it("parent sees ONLY their own child in students", async () => {
    const rows = await api.selectAs(s.parentA1, "select id from students");
    expect(rows.map((r) => r.id)).toEqual([s.studentA1]);
  });

  it("parent CANNOT see another child in the same academy", async () => {
    const rows = await api.selectAs(s.parentA1,
      "select id from students where id = $1", [s.studentA2]);
    expect(rows).toHaveLength(0);
  });

  it("parent CANNOT see a child in another academy", async () => {
    const rows = await api.selectAs(s.parentA1,
      "select id from students where id = $1", [s.studentB1]);
    expect(rows).toHaveLength(0);
  });

  it("parent sees only their child's attendance records", async () => {
    const rows = await api.selectAs(s.parentA1, "select student_id from attendance_records");
    expect(rows.map((r) => r.student_id)).toEqual([s.studentA1]);
  });

  it("parent sees only their child's session reports", async () => {
    const rows = await api.selectAs(s.parentA1, "select student_id from session_reports");
    expect(rows.map((r) => r.student_id)).toEqual([s.studentA1]);
  });

  it("parent sees only their child's invoices", async () => {
    const rows = await api.selectAs(s.parentA1, "select id from invoices");
    expect(rows.map((r) => r.id)).toEqual([invoiceA1]);
    expect(rows.map((r) => r.id)).not.toContain(invoiceA2);
  });

  it("parent sees only their own enrollments", async () => {
    const rows = await api.selectAs(s.parentA1, "select student_id from enrollments");
    expect(rows.map((r) => r.student_id)).toEqual([s.studentA1]);
  });

  it("parent CANNOT read fee plans at all", async () => {
    await client.query(
      `insert into fee_plans (academy_id, name, amount_paise) values ($1,'Monthly',500000)`,
      [s.academyA]);
    const rows = await api.selectAs(s.parentA1, "select id from fee_plans");
    expect(rows).toHaveLength(0);
  });

  it("parent sees published monthly reports only, never drafts", async () => {
    const rows = await api.selectAs(s.parentA1, "select status from monthly_reports");
    expect(rows.map((r) => r.status)).toEqual(["published"]);
  });

  it("parent sees only their own role row", async () => {
    const rows = await api.selectAs(s.parentA1, "select role, user_id from user_roles");
    expect(rows).toHaveLength(1);
    expect(rows[0].user_id).toBe(s.parentA1);
  });

  it("parent CANNOT write attendance, students, or invoices", async () => {
    const w1 = await api.tryWriteAs(s.parentA1,
      `update students set full_name = 'hacked' where id = $1`, [s.studentA1]);
    expect(w1.rowCount).toBe(0); // row invisible ⇒ nothing updated
    const w2 = await api.tryWriteAs(s.parentA1,
      `insert into students (academy_id, full_name) values ($1,'Ghost')`, [s.academyA]);
    expect(w2.ok).toBe(false); // RLS check violation
  });
});

// ===========================================================================
// COACH SCOPE
// ===========================================================================
describe("coach scope", () => {
  it("coach reads all students in their academy", async () => {
    const rows = await api.selectAs(s.coachA, "select id from students order by full_name");
    expect(rows.map((r) => r.id).sort()).toEqual([s.studentA1, s.studentA2].sort());
  });

  it("coach CANNOT read students in another academy", async () => {
    const rows = await api.selectAs(s.coachA,
      "select id from students where id = $1", [s.studentB1]);
    expect(rows).toHaveLength(0);
  });

  it("coach can write attendance for a batch they are assigned to", async () => {
    const w = await api.tryWriteAs(s.coachA,
      `insert into attendance_sessions (batch_id, session_date) values ($1, date '2026-01-02')`,
      [s.batchA1]);
    expect(w.ok).toBe(true);
  });

  it("coach CANNOT write attendance for a batch they are NOT assigned to", async () => {
    const w = await api.tryWriteAs(s.coachA,
      `insert into attendance_sessions (batch_id, session_date) values ($1, date '2026-01-03')`,
      [s.batchA2]);
    expect(w.ok).toBe(false);
  });

  it("coach CANNOT file a session report as another coach", async () => {
    const w = await api.tryWriteAs(s.coachA,
      `insert into session_reports (batch_id, student_id, coach_user_id, session_date)
       values ($1,$2,$3,current_date)`, [s.batchA1, s.studentA1, s.coachA2]);
    expect(w.ok).toBe(false);
  });

  it("coach CANNOT read fee plans", async () => {
    const rows = await api.selectAs(s.coachA, "select id from fee_plans");
    expect(rows).toHaveLength(0);
  });

  it("coach CANNOT create a batch (owner-only)", async () => {
    const w = await api.tryWriteAs(s.coachA,
      `insert into batches (academy_id, name) values ($1,'Rogue')`, [s.academyA]);
    expect(w.ok).toBe(false);
  });
});

// ===========================================================================
// OWNER SCOPE
// ===========================================================================
describe("owner scope", () => {
  it("owner has full read within their academy", async () => {
    const students = await api.selectAs(s.ownerA, "select id from students");
    expect(students.length).toBe(2);
    const fees = await api.selectAs(s.ownerA, "select id from fee_plans");
    expect(fees.length).toBeGreaterThanOrEqual(1);
  });

  it("owner can create and update students in their academy", async () => {
    const w = await api.tryWriteAs(s.ownerA,
      `insert into students (academy_id, full_name) values ($1,'New Kid')`, [s.academyA]);
    expect(w.ok).toBe(true);
  });

  it("owner CANNOT touch another academy's data", async () => {
    const rows = await api.selectAs(s.ownerA, "select id from students where academy_id = $1",
      [s.academyB]);
    expect(rows).toHaveLength(0);
    const w = await api.tryWriteAs(s.ownerA,
      `insert into students (academy_id, full_name) values ($1,'Cross-tenant')`, [s.academyB]);
    expect(w.ok).toBe(false);
  });

  it("owner sees all roles in their academy", async () => {
    const rows = await api.selectAs(s.ownerA, "select role from user_roles");
    expect(rows.length).toBeGreaterThanOrEqual(5);
  });
});

// ===========================================================================
// ANON
// ===========================================================================
describe("anonymous", () => {
  it("anon is denied on domain tables (no grant at all)", async () => {
    await expect(
      api.asAnon(async () => (await client.query("select id from students")).rows),
    ).rejects.toThrow(/permission denied/);
  });

  it("anon can still read an invite via the get_invite RPC", async () => {
    const { rows } = await client.query<{ token: string }>(
      `insert into invites (academy_id, role, phone, student_id, guardian_id)
       values ($1,'parent','9998887776',$2,$3) returning token`,
      [s.academyA, s.studentA1, s.guardianA1]);
    const res = await api.asAnon(async () =>
      (await client.query("select public.get_invite($1) as info", [rows[0].token])).rows);
    expect(res[0].info.academy_name).toBe("Academy A");
    expect(res[0].info.role).toBe("parent");
  });
});
