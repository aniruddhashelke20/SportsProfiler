import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { startTestDb, type TestDb } from "../supabase/test/harness";
import { makeApi, seedScenario, type Scenario } from "./helpers";

let db: TestDb;
let client: Client;
let api: ReturnType<typeof makeApi>;
let s: Scenario;
let milestoneA1: string;

beforeAll(async () => {
  db = await startTestDb();
  client = new Client({ connectionString: db.url });
  await client.connect();
  api = makeApi(client);
  s = await seedScenario(client);

  // A standing badge for studentA1 (superuser) for read/delete scope tests.
  const { rows } = await client.query<{ id: string }>(
    `insert into milestones_log (academy_id, student_id, title, awarded_by)
     values ($1, $2, 'First fifty', $3) returning id`,
    [s.academyA, s.studentA1, s.ownerA],
  );
  milestoneA1 = rows[0].id;
});

afterAll(async () => {
  await client?.end().catch(() => {});
  db?.stop();
});

describe("milestones write scope", () => {
  const award = (student: string, by: string) =>
    `insert into milestones_log (academy_id, student_id, title, awarded_by)
     values ('${s.academyA}', '${student}', 'Hat-trick', '${by}')`;

  it("lets an owner award a badge", async () => {
    const res = await api.tryWriteAs(s.ownerA, award(s.studentA1, s.ownerA));
    expect(res.ok).toBe(true);
  });

  it("lets a coach award a badge", async () => {
    const res = await api.tryWriteAs(s.coachA, award(s.studentA1, s.coachA));
    expect(res.ok).toBe(true);
  });

  it("denies a parent awarding a badge", async () => {
    const res = await api.tryWriteAs(s.parentA1, award(s.studentA1, s.parentA1));
    expect(res.ok).toBe(false);
  });

  it("denies an owner from another academy", async () => {
    const res = await api.tryWriteAs(s.ownerB, award(s.studentA1, s.ownerB));
    expect(res.ok).toBe(false);
  });
});

describe("milestones read scope", () => {
  it("lets the guardian read their child's badges but not another academy's parent", async () => {
    const mine = await api.selectAs(
      s.parentA1,
      "select id from milestones_log where student_id = $1",
      [s.studentA1],
    );
    expect(mine.length).toBeGreaterThanOrEqual(1);

    const none = await api.selectAs(
      s.parentB1,
      "select id from milestones_log where student_id = $1",
      [s.studentA1],
    );
    expect(none).toHaveLength(0);
  });
});

describe("milestones delete scope", () => {
  it("denies a coach removing a badge", async () => {
    const res = await api.tryWriteAs(s.coachA, `delete from milestones_log where id = $1`, [milestoneA1]);
    expect(res.ok).toBe(true); // delete of 0 rows isn't an error…
    expect(res.rowCount).toBe(0); // …but RLS filtered the row out, so nothing is removed.
  });

  it("lets the owner remove a badge", async () => {
    const res = await api.tryWriteAs(s.ownerA, `delete from milestones_log where id = $1`, [milestoneA1]);
    expect(res.ok).toBe(true);
    expect(res.rowCount).toBe(1);
  });
});
