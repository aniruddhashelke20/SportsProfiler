import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { startTestDb, type TestDb } from "../supabase/test/harness";

let db: TestDb;
let client: Client;

beforeAll(async () => {
  db = await startTestDb();
  client = new Client({ connectionString: db.url });
  await client.connect();
});

afterAll(async () => {
  await client?.end().catch(() => {});
  db?.stop();
});

describe("migrations apply cleanly", () => {
  it("creates all domain tables", async () => {
    const { rows } = await client.query<{ table_name: string }>(
      `select table_name from information_schema.tables
        where table_schema = 'public' and table_type = 'BASE TABLE'`,
    );
    const names = rows.map((r) => r.table_name);
    for (const t of [
      "academies", "branches", "profiles", "user_roles", "students",
      "guardians", "guardian_students", "batches", "batch_coaches",
      "enrollments", "attendance_sessions", "attendance_records", "fee_plans",
      "student_fee_assignments", "invoices", "payments",
      "session_report_templates", "session_reports", "monthly_reports",
      "milestones_log", "assessments", "assessment_results", "announcements",
      "notification_log", "invites",
    ]) {
      expect(names, `missing table ${t}`).toContain(t);
    }
  });

  it("forces RLS on every domain table", async () => {
    const { rows } = await client.query<{ relname: string; relforcerowsecurity: boolean }>(
      `select relname, relforcerowsecurity from pg_class
        where relnamespace = 'public'::regnamespace and relkind = 'r'`,
    );
    for (const r of rows) {
      expect(r.relforcerowsecurity, `RLS not forced on ${r.relname}`).toBe(true);
    }
  });

  it("exposes the tenancy RPCs", async () => {
    const { rows } = await client.query<{ proname: string }>(
      `select proname from pg_proc
        where pronamespace = 'public'::regnamespace
          and proname in ('create_academy_with_owner','invite_coach',
                          'add_student_with_guardian','accept_invite','get_invite')`,
    );
    expect(rows.length).toBe(5);
  });
});
