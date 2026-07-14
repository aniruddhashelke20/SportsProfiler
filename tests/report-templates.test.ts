import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { startTestDb, type TestDb } from "../supabase/test/harness";
import { makeApi, seedScenario, type Scenario } from "./helpers";
import { DEFAULT_FIELDS, resolveFields, fieldKeysOf, cleanFieldValue } from "../lib/reports/templates";

// ── Pure resolver (no DB) ────────────────────────────────────────────────────
describe("resolveFields", () => {
  it("falls back to the default set for null / empty / malformed input", () => {
    expect(resolveFields(null)).toEqual(DEFAULT_FIELDS);
    expect(resolveFields([])).toEqual(DEFAULT_FIELDS);
    expect(resolveFields("nope")).toEqual(DEFAULT_FIELDS);
    expect(resolveFields([{ key: "" }, { label: "x" }, 3])).toEqual(DEFAULT_FIELDS);
  });

  it("keeps well-formed fields, defaults a missing/unknown type to rating_5, drops malformed", () => {
    const fields = [
      { key: "batting", label: "Batting", type: "rating_5" },
      { key: "notes", label: "Notes", type: "text" },
      { key: "flags", label: "Flags", type: "tags" },
      { key: "spin", label: "Spin bowling" }, // no type -> rating_5
      { key: "weird", label: "Weird", type: "bogus" }, // unknown type -> rating_5
      { key: "  ", label: "blank key" }, // dropped
    ];
    expect(resolveFields(fields)).toEqual([
      { key: "batting", label: "Batting", type: "rating_5" },
      { key: "notes", label: "Notes", type: "text" },
      { key: "flags", label: "Flags", type: "tags" },
      { key: "spin", label: "Spin bowling", type: "rating_5" },
      { key: "weird", label: "Weird", type: "rating_5" },
    ]);
    expect(fieldKeysOf(resolveFields(fields))).toEqual(["batting", "notes", "flags", "spin", "weird"]);
  });
});

// ── Per-type value cleaning (the jsonb safety filter) ─────────────────────────
describe("cleanFieldValue", () => {
  it("keeps in-range integer ratings and rejects everything else", () => {
    expect(cleanFieldValue("rating_5", 4)).toBe(4);
    expect(cleanFieldValue("rating_5", 0)).toBeUndefined();
    expect(cleanFieldValue("rating_5", 6)).toBeUndefined();
    expect(cleanFieldValue("rating_5", 3.5)).toBeUndefined();
    expect(cleanFieldValue("rating_5", "4")).toBeUndefined();
    expect(cleanFieldValue("rating_5", ["4"])).toBeUndefined();
  });

  it("trims text and drops empties / non-strings", () => {
    expect(cleanFieldValue("text", "  good effort  ")).toBe("good effort");
    expect(cleanFieldValue("text", "   ")).toBeUndefined();
    expect(cleanFieldValue("text", 5)).toBeUndefined();
    expect((cleanFieldValue("text", "x".repeat(600)) as string).length).toBe(500);
  });

  it("normalizes tags: trims, dedupes, drops blanks/non-strings, caps at 10", () => {
    expect(cleanFieldValue("tags", [" late ", "late", "", 7, "keen"])).toEqual(["late", "keen"]);
    expect(cleanFieldValue("tags", [])).toBeUndefined();
    expect(cleanFieldValue("tags", "late")).toBeUndefined();
    expect(cleanFieldValue("tags", Array.from({ length: 15 }, (_, i) => `t${i}`))).toHaveLength(10);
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

  // studentA2 has a mixed-type report: a rating plus a text field and a tag list.
  // The monthly fold must average the rating and ignore the non-numeric values.
  await client.query(
    `insert into session_reports (batch_id, student_id, coach_user_id, session_date, data) values
       ($1, $2, $3, '2026-07-05', '{"batting":4,"notes":"great session","flags":["keen","late"]}')`,
    [s.batchA2, s.studentA2, s.coachA2],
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

  it("averages numeric fields but ignores text/tags values in the fold", async () => {
    await api.asUser(s.ownerA, async () => {
      await client.query("select public.generate_monthly_reports($1, $2)", [s.academyA, JUL]);
      const { rows } = await client.query<{ stats: { skills?: Record<string, unknown>; sessions_rated?: number } }>(
        "select stats from monthly_reports where student_id = $1 and month = $2",
        [s.studentA2, JUL],
      );
      const skills = rows[0].stats.skills ?? {};
      expect(skills.batting).toBe(4);
      expect(skills.notes).toBeUndefined(); // text value never enters the average
      expect(skills.flags).toBeUndefined(); // tags value never enters the average
      expect(rows[0].stats.sessions_rated).toBe(1);
    });
  });
});
