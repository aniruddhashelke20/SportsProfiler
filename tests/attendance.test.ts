import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { startTestDb, type TestDb } from "../supabase/test/harness";
import { makeApi, seedScenario, type Scenario } from "./helpers";

let db: TestDb;
let client: Client;
let api: ReturnType<typeof makeApi>;
let s: Scenario;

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

const recs = (studentId: string, status: string) =>
  JSON.stringify([{ student_id: studentId, status }]);

describe("upsert_attendance RPC", () => {
  it("lets the assigned coach save attendance for their batch", async () => {
    const rows = await api.asUser(s.coachA, async () =>
      (await client.query("select public.upsert_attendance($1,$2,$3::jsonb) as id",
        [s.batchA1, "2026-02-10", recs(s.studentA1, "present")])).rows);
    expect(rows[0].id).toBeTruthy();
  });

  it("is idempotent on replay and updates status in place (no duplicates)", async () => {
    await api.asUser(s.coachA, async () => {
      await client.query("select public.upsert_attendance($1,$2,$3::jsonb)",
        [s.batchA1, "2026-02-11", recs(s.studentA1, "present")]);
      // Replay same payload — simulates an offline device syncing twice.
      await client.query("select public.upsert_attendance($1,$2,$3::jsonb)",
        [s.batchA1, "2026-02-11", recs(s.studentA1, "present")]);
      // Then change the mark.
      await client.query("select public.upsert_attendance($1,$2,$3::jsonb)",
        [s.batchA1, "2026-02-11", recs(s.studentA1, "absent")]);

      const { rows } = await client.query(
        `select ar.status from attendance_records ar
         join attendance_sessions ses on ses.id = ar.attendance_session_id
         where ses.batch_id = $1 and ses.session_date = '2026-02-11'`, [s.batchA1]);
      expect(rows).toHaveLength(1);          // one record, not three
      expect(rows[0].status).toBe("absent"); // last write wins
    });
  });

  it("denies a coach saving attendance for a batch they don't coach", async () => {
    const res = await api.tryWriteAs(s.coachA,
      "select public.upsert_attendance($1,$2,$3::jsonb)",
      [s.batchA2, "2026-02-12", recs(s.studentA2, "present")]);
    expect(res.ok).toBe(false);
  });

  it("lets the owner save attendance for any batch in their academy", async () => {
    const res = await api.tryWriteAs(s.ownerA,
      "select public.upsert_attendance($1,$2,$3::jsonb)",
      [s.batchA2, "2026-02-13", recs(s.studentA2, "late")]);
    expect(res.ok).toBe(true);
  });
});
