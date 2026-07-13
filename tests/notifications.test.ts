import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { startTestDb, type TestDb } from "../supabase/test/harness";
import { makeApi, seedScenario, type Scenario } from "./helpers";

let db: TestDb;
let client: Client;
let api: ReturnType<typeof makeApi>;
let s: Scenario;
let academyRowId: string; // academy-A row, no user_id
let parentRowId: string; // academy-A row addressed to parentA1

beforeAll(async () => {
  db = await startTestDb();
  client = new Client({ connectionString: db.url });
  await client.connect();
  api = makeApi(client);
  s = await seedScenario(client);

  const { rows } = await client.query<{ id: string }>(
    `insert into notification_log (academy_id, user_id, channel, payload, status) values
       ($1, null, 'sms', '{}', 'sent'),
       ($1, $2,   'sms', '{}', 'sent')
     returning id`,
    [s.academyA, s.parentA1],
  );
  academyRowId = rows[0].id;
  parentRowId = rows[1].id;
});

afterAll(async () => {
  await client?.end().catch(() => {});
  db?.stop();
});

describe("notification_log read scope", () => {
  it("lets the academy owner read every notification in their academy", async () => {
    const rows = await api.selectAs(
      s.ownerA,
      "select id from notification_log where academy_id = $1",
      [s.academyA],
    );
    expect(rows.map((r) => r.id).sort()).toEqual([academyRowId, parentRowId].sort());
  });

  it("lets a parent read their own notification but not an academy-wide one", async () => {
    const rows = await api.selectAs(
      s.parentA1,
      "select id from notification_log where academy_id = $1",
      [s.academyA],
    );
    expect(rows.map((r) => r.id)).toEqual([parentRowId]); // not academyRowId (user_id null)
  });

  it("hides the academy's notifications from a coach", async () => {
    const rows = await api.selectAs(
      s.coachA,
      "select id from notification_log where academy_id = $1",
      [s.academyA],
    );
    expect(rows).toHaveLength(0);
  });

  it("hides one academy's notifications from another academy's owner", async () => {
    const rows = await api.selectAs(
      s.ownerB,
      "select id from notification_log where academy_id = $1",
      [s.academyA],
    );
    expect(rows).toHaveLength(0);
  });
});

describe("notification_log insert scope", () => {
  const insert =
    "insert into notification_log (academy_id, user_id, channel, payload, status) values ($1, null, 'sms', '{}', 'sent')";

  it("lets the academy owner log a notification", async () => {
    const res = await api.tryWriteAs(s.ownerA, insert, [s.academyA]);
    expect(res.ok).toBe(true);
  });

  it("denies a coach", async () => {
    const res = await api.tryWriteAs(s.coachA, insert, [s.academyA]);
    expect(res.ok).toBe(false);
  });

  it("denies a parent", async () => {
    const res = await api.tryWriteAs(s.parentA1, insert, [s.academyA]);
    expect(res.ok).toBe(false);
  });

  it("denies an owner from another academy", async () => {
    const res = await api.tryWriteAs(s.ownerB, insert, [s.academyA]);
    expect(res.ok).toBe(false);
  });

  it("denies an academy-less (user-only) row via the owner policy", async () => {
    const res = await api.tryWriteAs(
      s.ownerA,
      "insert into notification_log (academy_id, user_id, channel, payload, status) values (null, $1, 'sms', '{}', 'sent')",
      [s.ownerA],
    );
    expect(res.ok).toBe(false); // with check requires academy_id not null
  });
});
