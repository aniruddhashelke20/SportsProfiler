import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { startTestDb, type TestDb } from "../supabase/test/harness";
import { makeApi, seedScenario, type Scenario } from "./helpers";
import { DEFAULT_FIELDS, resolveRatingFields, ratingKeysOf } from "../lib/reports/templates";

// ── Pure resolver (no DB) ────────────────────────────────────────────────────
describe("resolveRatingFields", () => {
  it("falls back to the default set for null / empty / malformed input", () => {
    expect(resolveRatingFields(null)).toEqual(DEFAULT_FIELDS);
    expect(resolveRatingFields([])).toEqual(DEFAULT_FIELDS);
    expect(resolveRatingFields("nope")).toEqual(DEFAULT_FIELDS);
    expect(resolveRatingFields([{ key: "" }, { label: "x" }, 3])).toEqual(DEFAULT_FIELDS);
  });

  it("keeps well-formed fields and drops malformed ones", () => {
    const fields = [
      { key: "batting", label: "Batting", type: "rating_5" },
      { key: "spin", label: "Spin bowling" },
      { key: "  ", label: "blank key" }, // dropped
    ];
    expect(resolveRatingFields(fields)).toEqual([
      { key: "batting", label: "Batting" },
      { key: "spin", label: "Spin bowling" },
    ]);
    expect(ratingKeysOf(resolveRatingFields(fields))).toEqual(["batting", "spin"]);
  });
});

// ── DB: RLS + constraint + end-to-end fold ───────────────────────────────────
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

  // Two rated sessions for studentA1 in July, including a CUSTOM key ('agility')
  // that isn't in the default skill set — to prove custom fields reach parents.
  await client.query(
    `insert into session_reports (batch_id, student_id, coach_user_id, session_date, data) values
       ($1, $2, $3, '2026-07-03', '{"batting":5,"agility":3}'),
       ($1, $2, $3, '2026-07-10', '{"batting":3,"agility":1}')`,
    [s.batchA1, s.studentA1, s.coachA],
  );
});

afterAll(async () => {
  await client?.end().catch(() => {});
  db?.stop();
});

describe("session_report_templates write scope", () => {
  const insert =
    "insert into session_report_templates (academy_id, name, fields) values ($1, 'Skills', '[]'::jsonb)";

  it("lets the academy owner create a template", async () => {
    expect((await api.tryWriteAs(s.ownerA, insert, [s.academyA])).ok).toBe(true);
  });

  it("lets staff read but not write", async () => {
    // Seed one (superuser) so the coach has something to read.
    await client.query("begin");
    try {
      await client.query(insert, [s.academyA]);
      await client.query("commit");
    } catch (e) {
      await client.query("rollback");
      throw e;
    }
    const rows = await api.selectAs(
      s.coachA,
      "select id from session_report_templates where academy_id = $1",
      [s.academyA],
    );
    expect(rows).toHaveLength(1);
    expect((await api.tryWriteAs(s.coachA, insert, [s.academyA])).ok).toBe(false);
    // cleanup so the unique-constraint test below starts clean
    await client.query("delete from session_report_templates where academy_id = $1", [s.academyA]);
  });

  it("denies a parent and a cross-academy owner", async () => {
    expect((await api.tryWriteAs(s.parentA1, insert, [s.academyA])).ok).toBe(false);
    expect((await api.tryWriteAs(s.ownerB, insert, [s.academyA])).ok).toBe(false);
  });

  it("allows only one template per academy (0024 unique key)", async () => {
    await api.asUser(s.ownerA, async () => {
      await client.query(insert, [s.academyA]);
      await expect(client.query(insert, [s.academyA])).rejects.toThrow();
    });
  });
});

describe("custom skill keys fold into monthly reports", () => {
  it("averages a custom rating key and surfaces it in stats.skills", async () => {
    await api.asUser(s.ownerA, async () => {
      await client.query("select public.generate_monthly_reports($1, $2)", [s.academyA, JUL]);
      const { rows } = await client.query<{ stats: { skills?: Record<string, number>; sessions_rated?: number } }>(
        "select stats from monthly_reports where student_id = $1 and month = $2",
        [s.studentA1, JUL],
      );
      const skills = rows[0].stats.skills ?? {};
      expect(skills.batting).toBe(4); // (5 + 3) / 2
      expect(skills.agility).toBe(2); // (3 + 1) / 2 — a non-default key still folds
      expect(rows[0].stats.sessions_rated).toBe(2);
    });
  });
});
