import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { startTestDb, type TestDb } from "../supabase/test/harness";
import { makeApi, seedScenario, type Scenario } from "./helpers";

let db: TestDb;
let client: Client;
let api: ReturnType<typeof makeApi>;
let s: Scenario;
let annAcademy: string; // academy-A, whole-academy (batch_id null)
let annBatchA1: string; // academy-A, scoped to batchA1
let batchB: string; // a batch in academy B, for the cross-tenant guard

beforeAll(async () => {
  db = await startTestDb();
  client = new Client({ connectionString: db.url });
  await client.connect();
  api = makeApi(client);
  s = await seedScenario(client);

  const one = async (sql: string, p: unknown[] = []) =>
    (await client.query<{ id: string }>(sql, p)).rows[0].id;

  // A batch owned by academy B — target for the cross-tenant insert guard.
  const branchB = await one(
    `insert into branches (academy_id, name) values ($1, 'B-Main') returning id`,
    [s.academyB],
  );
  batchB = await one(
    `insert into batches (academy_id, branch_id, name) values ($1, $2, 'B-U14') returning id`,
    [s.academyB, branchB],
  );

  annAcademy = await one(
    `insert into announcements (academy_id, title, body) values ($1, 'Holiday', 'No sessions Fri') returning id`,
    [s.academyA],
  );
  annBatchA1 = await one(
    `insert into announcements (academy_id, batch_id, title) values ($1, $2, 'U-14 kit') returning id`,
    [s.academyA, s.batchA1],
  );
});

afterAll(async () => {
  await client?.end().catch(() => {});
  db?.stop();
});

describe("announcements read scope", () => {
  it("shows staff every announcement in their academy", async () => {
    const rows = await api.selectAs(
      s.coachA,
      "select id from announcements where academy_id = $1",
      [s.academyA],
    );
    expect(rows.map((r) => r.id).sort()).toEqual([annAcademy, annBatchA1].sort());
  });

  it("shows a guardian the academy-wide post and their own batch's post", async () => {
    // parentA1 guards studentA1, who is enrolled in batchA1.
    const rows = await api.selectAs(
      s.parentA1,
      "select id from announcements where academy_id = $1",
      [s.academyA],
    );
    expect(rows.map((r) => r.id).sort()).toEqual([annAcademy, annBatchA1].sort());
  });

  it("hides another batch's announcement from a guardian not in it", async () => {
    // parentA2's child is in batchA2, not batchA1.
    const rows = await api.selectAs(
      s.parentA2,
      "select id from announcements where academy_id = $1",
      [s.academyA],
    );
    expect(rows.map((r) => r.id)).toEqual([annAcademy]); // batchA1 post hidden
  });

  it("hides one academy's announcements from another academy", async () => {
    for (const uid of [s.ownerB, s.parentB1]) {
      const rows = await api.selectAs(
        uid,
        "select id from announcements where academy_id = $1",
        [s.academyA],
      );
      expect(rows).toHaveLength(0);
    }
  });
});

describe("announcements insert scope", () => {
  const insert = "insert into announcements (academy_id, title) values ($1, 'Notice')";

  it("lets an owner and a coach post an academy-wide announcement", async () => {
    expect((await api.tryWriteAs(s.ownerA, insert, [s.academyA])).ok).toBe(true);
    expect((await api.tryWriteAs(s.coachA, insert, [s.academyA])).ok).toBe(true);
  });

  it("denies a parent posting", async () => {
    expect((await api.tryWriteAs(s.parentA1, insert, [s.academyA])).ok).toBe(false);
  });

  it("denies an owner from another academy", async () => {
    expect((await api.tryWriteAs(s.ownerB, insert, [s.academyA])).ok).toBe(false);
  });

  it("lets staff post to a batch in their own academy", async () => {
    const res = await api.tryWriteAs(
      s.ownerA,
      "insert into announcements (academy_id, batch_id, title) values ($1, $2, 'Batch notice')",
      [s.academyA, s.batchA1],
    );
    expect(res.ok).toBe(true);
  });

  it("denies posting to another academy's batch (cross-tenant guard, 0023)", async () => {
    const res = await api.tryWriteAs(
      s.ownerA,
      "insert into announcements (academy_id, batch_id, title) values ($1, $2, 'Sneaky')",
      [s.academyA, batchB],
    );
    expect(res.ok).toBe(false);
  });
});

describe("announcements delete scope", () => {
  const del = "delete from announcements where id = $1";

  it("lets the academy owner delete an announcement", async () => {
    const res = await api.tryWriteAs(s.ownerA, del, [annAcademy]);
    expect(res.ok).toBe(true);
    expect(res.rowCount).toBe(1);
  });

  it("does not let a coach delete (owner-only; affects zero rows)", async () => {
    const res = await api.tryWriteAs(s.coachA, del, [annAcademy]);
    expect(res.ok).toBe(true); // USING clause filters the row rather than erroring
    expect(res.rowCount).toBe(0);
  });

  it("does not let an owner from another academy delete", async () => {
    const res = await api.tryWriteAs(s.ownerB, del, [annAcademy]);
    expect(res.rowCount).toBe(0);
  });
});
