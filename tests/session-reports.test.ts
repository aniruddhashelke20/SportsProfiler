import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { startTestDb, type TestDb } from "../supabase/test/harness";
import { makeApi, seedScenario, type Scenario } from "./helpers";

let db: TestDb;
let client: Client;
let api: ReturnType<typeof makeApi>;
let s: Scenario;

const JUL = "2026-07-01";

beforeAll(async () => {
  db = await startTestDb();
  client = new Client({ connectionString: db.url });
  await client.connect();
  api = makeApi(client);
  s = await seedScenario(client);
});

afterAll(async () => {
  await client?.end().catch(() => {});
  db?.stop();
});

describe("session_reports write scope", () => {
  const insertFor = (batch: string, coach: string) =>
    `insert into session_reports (batch_id, student_id, coach_user_id, session_date, data, note)
     values ('${batch}', '${s.studentA1}', '${coach}', '2026-07-15', '{"batting":4}'::jsonb, 'good session')`;

  it("lets a coach report on a student in their own batch", async () => {
    const res = await api.tryWriteAs(s.coachA, insertFor(s.batchA1, s.coachA));
    expect(res.ok).toBe(true);
  });

  it("denies a coach reporting on a batch they don't coach", async () => {
    // coachA is not assigned to batchA2.
    const res = await api.tryWriteAs(s.coachA, insertFor(s.batchA2, s.coachA));
    expect(res.ok).toBe(false);
  });

  it("denies a coach attributing a report to another coach", async () => {
    const res = await api.tryWriteAs(s.coachA, insertFor(s.batchA1, s.coachA2));
    expect(res.ok).toBe(false);
  });

  it("denies a parent writing a session report", async () => {
    const res = await api.tryWriteAs(s.parentA1, insertFor(s.batchA1, s.parentA1));
    expect(res.ok).toBe(false);
  });

  it("upserts idempotently on (batch, student, date)", async () => {
    await api.asUser(s.coachA, async () => {
      const upsert = `insert into session_reports (batch_id, student_id, coach_user_id, session_date, data, note)
        values ($1, $2, $3, '2026-07-20', $4::jsonb, $5)
        on conflict (batch_id, student_id, session_date)
        do update set data = excluded.data, note = excluded.note`;
      await client.query(upsert, [s.batchA1, s.studentA1, s.coachA, '{"batting":3}', "v1"]);
      await client.query(upsert, [s.batchA1, s.studentA1, s.coachA, '{"batting":5}', "v2"]);

      const { rows } = await client.query(
        "select data, note from session_reports where batch_id = $1 and student_id = $2 and session_date = '2026-07-20'",
        [s.batchA1, s.studentA1],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].note).toBe("v2");
      expect(rows[0].data).toEqual({ batting: 5 });
    });
  });
});

describe("session_reports read scope", () => {
  beforeAll(async () => {
    // A standing report for studentA1 (superuser, persists across RLS reads).
    await client.query(
      `insert into session_reports (batch_id, student_id, coach_user_id, session_date, data, note)
       values ($1, $2, $3, '2026-07-25', '{"bowling":4}'::jsonb, 'nice')`,
      [s.batchA1, s.studentA1, s.coachA],
    );
  });

  it("lets the guardian read their child's report but not another academy's parent", async () => {
    const mine = await api.selectAs(
      s.parentA1,
      "select id from session_reports where student_id = $1",
      [s.studentA1],
    );
    expect(mine.length).toBeGreaterThanOrEqual(1);

    const none = await api.selectAs(
      s.parentB1,
      "select id from session_reports where student_id = $1",
      [s.studentA1],
    );
    expect(none).toHaveLength(0);
  });
});

describe("generate_monthly_reports folds skill averages", () => {
  // Use studentA2 (no other seeded reports) so the averages are isolated.
  beforeAll(async () => {
    await client.query(
      `insert into session_reports (batch_id, student_id, coach_user_id, session_date, data, note) values
        ($1, $2, $3, '2026-07-02', '{"batting":4,"bowling":2}'::jsonb, null),
        ($1, $2, $3, '2026-07-09', '{"batting":5,"bowling":3,"fielding":4}'::jsonb, null)`,
      [s.batchA2, s.studentA2, s.coachA2],
    );
  });

  it("averages each skill across the month and counts rated sessions", async () => {
    await api.asUser(s.ownerA, async () => {
      await client.query("select public.generate_monthly_reports($1, $2)", [s.academyA, JUL]);
      const { rows } = await client.query<{ stats: Record<string, unknown> }>(
        "select stats from monthly_reports where student_id = $1 and month = $2",
        [s.studentA2, JUL],
      );
      const skills = rows[0].stats.skills as Record<string, number>;
      expect(skills.batting).toBe(4.5);
      expect(skills.bowling).toBe(2.5);
      expect(skills.fielding).toBe(4);
      expect(rows[0].stats.sessions_rated).toBe(2);
    });
  });
});
