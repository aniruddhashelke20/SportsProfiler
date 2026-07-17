import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { startTestDb, type TestDb } from "../supabase/test/harness";
import { makeApi, seedScenario, type Scenario } from "./helpers";

let db: TestDb;
let client: Client;
let api: ReturnType<typeof makeApi>;
let s: Scenario;

const JUL = "2026-07-01";
const JUN = "2026-06-01";

/** Mark one session for a student on a date with a given status (superuser). */
async function mark(batchId: string, studentId: string, date: string, status: string) {
  const { rows } = await client.query<{ id: string }>(
    `insert into attendance_sessions (batch_id, session_date) values ($1, $2)
     on conflict (batch_id, session_date) do update set session_date = excluded.session_date
     returning id`,
    [batchId, date],
  );
  await client.query(
    `insert into attendance_records (attendance_session_id, student_id, status) values ($1, $2, $3)
     on conflict (attendance_session_id, student_id) do update set status = excluded.status`,
    [rows[0].id, studentId, status],
  );
}

beforeAll(async () => {
  db = await startTestDb();
  client = new Client({ connectionString: db.url });
  await client.connect();
  api = makeApi(client);
  s = await seedScenario(client);

  // studentA1 (batchA1): July → present, present, absent, late  → 3/4 attended = 75%.
  await mark(s.batchA1, s.studentA1, "2026-07-02", "present");
  await mark(s.batchA1, s.studentA1, "2026-07-04", "present");
  await mark(s.batchA1, s.studentA1, "2026-07-09", "absent");
  await mark(s.batchA1, s.studentA1, "2026-07-11", "late");
  // June → present, absent → 1/2 = 50%, so July delta = +25.
  await mark(s.batchA1, s.studentA1, "2026-06-03", "present");
  await mark(s.batchA1, s.studentA1, "2026-06-05", "absent");
});

afterAll(async () => {
  await client?.end().catch(() => {});
  db?.stop();
});

describe("generate_monthly_reports RPC", () => {
  it("compiles one draft report per active student and is idempotent", async () => {
    await api.asUser(s.ownerA, async () => {
      const first = await client.query<{ generate_monthly_reports: number }>(
        "select public.generate_monthly_reports($1, $2) as generate_monthly_reports",
        [s.academyA, JUL],
      );
      // Two active academy-A students (Aarav, Vivaan).
      expect(first.rows[0].generate_monthly_reports).toBe(2);

      const again = await client.query<{ generate_monthly_reports: number }>(
        "select public.generate_monthly_reports($1, $2) as generate_monthly_reports",
        [s.academyA, JUL],
      );
      expect(again.rows[0].generate_monthly_reports).toBe(0);

      const { rows } = await client.query(
        `select count(*)::int as n from monthly_reports
         where academy_id = $1 and month = $2 and status = 'draft'`,
        [s.academyA, JUL],
      );
      expect(rows[0].n).toBe(2);
    });
  });

  it("computes attendance %, breakdown, and delta vs the previous month", async () => {
    await api.asUser(s.ownerA, async () => {
      await client.query("select public.generate_monthly_reports($1, $2)", [s.academyA, JUL]);
      const { rows } = await client.query<{ stats: Record<string, number | null> }>(
        "select stats from monthly_reports where student_id = $1 and month = $2",
        [s.studentA1, JUL],
      );
      const st = rows[0].stats;
      expect(st.sessions).toBe(4);
      expect(st.present).toBe(2);
      expect(st.absent).toBe(1);
      expect(st.late).toBe(1);
      expect(st.attendance_pct).toBe(75); // (present+late)/sessions
      expect(st.prev_attendance_pct).toBe(50);
      expect(st.delta_pct).toBe(25);
    });
  });

  it("folds the month's badges into milestone_ids and excludes other months", async () => {
    // Two July badges for studentA1 and one June badge (out of the July window).
    const { rows: awarded } = await client.query<{ id: string }>(
      `insert into milestones_log (academy_id, student_id, title, awarded_on) values
         ($1, $2, 'First fifty',  '2026-07-05'),
         ($1, $2, 'Best fielder', '2026-07-20'),
         ($1, $2, 'June award',   '2026-06-15')
       returning id`,
      [s.academyA, s.studentA1],
    );
    const julyIds = [awarded[0].id, awarded[1].id];

    await api.asUser(s.ownerA, async () => {
      // Recompile July for a fresh student (studentA2 has no report yet here is
      // already compiled above; use a not-yet-compiled month for studentA1 by
      // clearing then recompiling would break other tests, so assert on a fresh
      // compile via a superuser-truncated copy month).
      await client.query("delete from monthly_reports where student_id = $1 and month = $2", [
        s.studentA1,
        JUL,
      ]);
      await client.query("select public.generate_monthly_reports($1, $2)", [s.academyA, JUL]);

      const { rows } = await client.query<{ milestone_ids: string[] }>(
        "select milestone_ids from monthly_reports where student_id = $1 and month = $2",
        [s.studentA1, JUL],
      );
      // Only the two July badges, in award order; the June badge is excluded.
      expect(rows[0].milestone_ids).toEqual(julyIds);
    });
  });

  it("has a null delta for a student with no prior month", async () => {
    await api.asUser(s.ownerA, async () => {
      await client.query("select public.generate_monthly_reports($1, $2)", [s.academyA, JUL]);
      const { rows } = await client.query<{ stats: Record<string, number | null> }>(
        "select stats from monthly_reports where student_id = $1 and month = $2",
        [s.studentA2, JUL],
      );
      // studentA2 has no attendance at all → 0%, no previous data.
      expect(rows[0].stats.sessions).toBe(0);
      expect(rows[0].stats.attendance_pct).toBe(0);
      expect(rows[0].stats.prev_attendance_pct).toBeNull();
      expect(rows[0].stats.delta_pct).toBeNull();
    });
  });

  it("denies a coach compiling the academy's reports", async () => {
    const res = await api.tryWriteAs(
      s.coachA,
      "select public.generate_monthly_reports($1, $2)",
      [s.academyA, JUN],
    );
    expect(res.ok).toBe(false);
  });

  it("denies an owner compiling another academy", async () => {
    const res = await api.tryWriteAs(
      s.ownerB,
      "select public.generate_monthly_reports($1, $2)",
      [s.academyA, JUN],
    );
    expect(res.ok).toBe(false);
  });
});

describe("monthly report read scope", () => {
  it("hides draft reports from parents but shows them once published", async () => {
    // A standing draft report (superuser insert, so it persists across the
    // rolled-back RLS read transactions below).
    await client.query(
      `insert into monthly_reports (academy_id, student_id, month, stats, status)
       values ($1, $2, $3, '{}'::jsonb, 'draft')`,
      [s.academyA, s.studentA1, JUL],
    );

    // Draft: parent sees nothing.
    let rows = await api.selectAs(
      s.parentA1,
      "select id from monthly_reports where student_id = $1 and month = $2",
      [s.studentA1, JUL],
    );
    expect(rows).toHaveLength(0);

    // Publish, then the parent can read it.
    await client.query(
      "update monthly_reports set status = 'published', published_at = now() where student_id = $1 and month = $2",
      [s.studentA1, JUL],
    );
    rows = await api.selectAs(
      s.parentA1,
      "select id from monthly_reports where student_id = $1 and month = $2",
      [s.studentA1, JUL],
    );
    expect(rows).toHaveLength(1);

    // A parent from another academy still sees nothing.
    const none = await api.selectAs(
      s.parentB1,
      "select id from monthly_reports where student_id = $1 and month = $2",
      [s.studentA1, JUL],
    );
    expect(none).toHaveLength(0);
  });
});

// 0025: a coach authors reports for THEIR batches' students only; the owner
// authors any. studentA1 ∈ batchA1 (coachA); studentA2 ∈ batchA2 (coachA2).
describe("monthly report write scope (coach authoring)", () => {
  const MAY = "2026-05-01";
  const editNote = "update monthly_reports set coach_note = 'x' where student_id = $1 and month = $2";
  const publish =
    "update monthly_reports set status = 'published', published_at = now() where student_id = $1 and month = $2";

  beforeAll(async () => {
    await client.query(
      `insert into monthly_reports (academy_id, student_id, month, stats, status) values
         ($1, $2, $3, '{}'::jsonb, 'draft'),
         ($1, $4, $3, '{}'::jsonb, 'draft')
       on conflict (student_id, month) do nothing`,
      [s.academyA, s.studentA1, MAY, s.studentA2],
    );
  });

  it("lets a coach edit and publish a report for their own batch's student", async () => {
    expect((await api.tryWriteAs(s.coachA, editNote, [s.studentA1, MAY])).rowCount).toBe(1);
    expect((await api.tryWriteAs(s.coachA, publish, [s.studentA1, MAY])).rowCount).toBe(1);
  });

  it("denies a coach authoring a student outside their batches (0 rows, no error)", async () => {
    const res = await api.tryWriteAs(s.coachA, editNote, [s.studentA2, MAY]);
    expect(res.ok).toBe(true); // RLS USING filters the row; it does not raise
    expect(res.rowCount).toBe(0); // ...so nothing is written
  });

  it("lets the batch's own coach author that student", async () => {
    expect((await api.tryWriteAs(s.coachA2, editNote, [s.studentA2, MAY])).rowCount).toBe(1);
  });

  it("lets the owner author any student's report", async () => {
    expect((await api.tryWriteAs(s.ownerA, editNote, [s.studentA2, MAY])).rowCount).toBe(1);
  });

  it("denies a parent and a cross-academy owner", async () => {
    expect((await api.tryWriteAs(s.parentA1, editNote, [s.studentA1, MAY])).rowCount).toBe(0);
    expect((await api.tryWriteAs(s.ownerB, editNote, [s.studentA1, MAY])).rowCount).toBe(0);
  });
});
