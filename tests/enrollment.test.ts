import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { startTestDb, type TestDb } from "../supabase/test/harness";
import { makeApi, seedScenario, type Scenario } from "./helpers";

let db: TestDb;
let client: Client;
let api: ReturnType<typeof makeApi>;
let s: Scenario;
let batchB: string; // a batch in academy B

beforeAll(async () => {
  db = await startTestDb();
  client = new Client({ connectionString: db.url });
  await client.connect();
  api = makeApi(client);
  s = await seedScenario(client);
  const { rows } = await client.query<{ id: string }>(
    `insert into batches (academy_id, name) values ($1,'B-batch') returning id`, [s.academyB]);
  batchB = rows[0].id;
});

afterAll(async () => {
  await client?.end().catch(() => {});
  db?.stop();
});

describe("enrollment tenant guard (0016)", () => {
  it("owner can enroll their own student into their own batch", async () => {
    const res = await api.tryWriteAs(s.ownerA,
      `insert into enrollments (student_id, batch_id) values ($1,$2)`, [s.studentA1, s.batchA2]);
    expect(res.ok).toBe(true);
  });

  it("owner CANNOT enroll their student into another academy's batch", async () => {
    const res = await api.tryWriteAs(s.ownerA,
      `insert into enrollments (student_id, batch_id) values ($1,$2)`, [s.studentA1, batchB]);
    expect(res.ok).toBe(false);
  });

  it("owner CANNOT enroll another academy's student into their batch", async () => {
    const res = await api.tryWriteAs(s.ownerA,
      `insert into enrollments (student_id, batch_id) values ($1,$2)`, [s.studentB1, s.batchA1]);
    expect(res.ok).toBe(false);
  });

  it("coach CANNOT enroll students (owner-only)", async () => {
    const res = await api.tryWriteAs(s.coachA,
      `insert into enrollments (student_id, batch_id) values ($1,$2)`, [s.studentA2, s.batchA1]);
    expect(res.ok).toBe(false);
  });
});
