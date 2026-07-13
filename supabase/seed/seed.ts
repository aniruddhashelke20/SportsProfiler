/**
 * Demo seed for CreaseOS.
 *
 * Creates: 1 academy, 2 branches, 4 batches, 2 coaches, 40 students each with a
 * guardian, fee plans, ~2 weeks of attendance + session reports, and a mix of
 * paid / due invoices.
 *
 * Requires the Supabase stack running (`pnpm db:start`) and these env vars:
 *   NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 * Run with: `pnpm db:seed`
 *
 * Demo logins (phone OTP, code 123456 via config.toml test_otp):
 *   Owner   +91 90000 00001
 *   Coach 1 +91 90000 00002
 *   Coach 2 +91 90000 00003
 *   Parent  +91 90000 00010  (linked to the first student)
 */
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { subDays, format } from "date-fns";

config({ path: ".env.local" });

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey || serviceKey.startsWith("placeholder")) {
  console.error(
    "Seed needs a running Supabase stack. Start it with `pnpm db:start`, copy the\n" +
      "service_role key into .env.local, then re-run `pnpm db:seed`.",
  );
  process.exit(1);
}

const db = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const FIRST = ["Aarav", "Vivaan", "Aditya", "Vihaan", "Arjun", "Reyansh", "Ayaan", "Krishna",
  "Ishaan", "Shaurya", "Advik", "Rudra", "Dhruv", "Kabir", "Ansh", "Aryan", "Rohan", "Neil",
  "Yash", "Devansh"];
const LAST = ["Sharma", "Patil", "Iyer", "Nair", "Reddy", "Gupta", "Mehta", "Joshi", "Rao", "Desai"];

async function createUser(phone: string, fullName: string): Promise<string> {
  const { data, error } = await db.auth.admin.createUser({
    phone,
    phone_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error) throw error;
  return data.user.id;
}

async function insert<T = { id: string }>(table: string, row: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.from(table).insert(row).select().single();
  if (error) throw new Error(`${table}: ${error.message}`);
  return data as T;
}

async function main() {
  console.log("Seeding CreaseOS demo data…");

  // Users
  const ownerId = await createUser("+919000000001", "Rahul Verma");
  const coach1 = await createUser("+919000000002", "Sanjay Kulkarni");
  const coach2 = await createUser("+919000000003", "Priya Menon");
  const demoParent = await createUser("+919000000010", "Amit Sharma");

  // Academy + branches
  const academy = await insert("academies", { name: "Cover Drive Cricket Academy", city: "Pune", phone: "+912012345678" });
  const academyId = academy.id;
  await db.from("user_roles").insert([
    { user_id: ownerId, academy_id: academyId, role: "owner" },
    { user_id: coach1, academy_id: academyId, role: "coach" },
    { user_id: coach2, academy_id: academyId, role: "coach" },
  ]);

  const branchA = await insert("branches", { academy_id: academyId, name: "Deccan Ground", address: "FC Road, Pune" });
  const branchB = await insert("branches", { academy_id: academyId, name: "Baner Turf", address: "Baner, Pune" });

  // Batches (2 per branch) + coach assignment
  const schedule = { days: ["mon", "wed", "fri"], start_time: "17:00", end_time: "18:30" };
  const batches = [] as string[];
  const batchDefs = [
    { branch: branchA.id, name: "Sub-Junior (U-12)", age: "U-12", coach: coach1 },
    { branch: branchA.id, name: "Junior (U-14)", age: "U-14", coach: coach1 },
    { branch: branchB.id, name: "Youth (U-16)", age: "U-16", coach: coach2 },
    { branch: branchB.id, name: "Senior (U-19)", age: "U-19", coach: coach2 },
  ];
  for (const b of batchDefs) {
    const batch = await insert("batches", {
      academy_id: academyId, branch_id: b.branch, name: b.name, age_group: b.age,
      schedule, capacity: 20,
    });
    batches.push(batch.id);
    await db.from("batch_coaches").insert({ batch_id: batch.id, coach_user_id: b.coach });
  }

  // Fee plans
  const monthly = await insert("fee_plans", {
    academy_id: academyId, name: "Monthly", amount_paise: 200000, period: "monthly", admission_fee_paise: 500000,
  });

  // Students + guardians + enrollment
  const studentIds: { id: string; batch: string }[] = [];
  for (let i = 0; i < 40; i++) {
    const name = `${FIRST[i % FIRST.length]} ${LAST[i % LAST.length]}`;
    const batchId = batches[i % batches.length];
    const student = await insert("students", {
      academy_id: academyId,
      branch_id: i % 2 === 0 ? branchA.id : branchB.id,
      full_name: name,
      status: "active",
      jersey_no: i + 1,
    });
    studentIds.push({ id: student.id, batch: batchId });

    // First student's guardian is the demo parent (linked to an auth user).
    const guardian = await insert("guardians", {
      academy_id: academyId,
      user_id: i === 0 ? demoParent : null,
      full_name: i === 0 ? "Amit Sharma" : `Guardian of ${name}`,
      phone: i === 0 ? "+919000000010" : `+9198765${String(43000 + i).padStart(5, "0")}`,
      relation: "Father",
    });
    await db.from("guardian_students").insert({ guardian_id: guardian.id, student_id: student.id });
    await db.from("enrollments").insert({ student_id: student.id, batch_id: batchId, status: "active" });
    await db.from("student_fee_assignments").insert({
      student_id: student.id, fee_plan_id: monthly.id, start_month: "2026-07-01",
    });
  }

  // ~2 weeks of attendance + session reports (Mon/Wed/Fri).
  const today = new Date("2026-07-07");
  const sessionDates: string[] = [];
  for (let d = 0; d < 16; d++) {
    const day = subDays(today, d);
    if ([1, 3, 5].includes(day.getDay())) sessionDates.push(format(day, "yyyy-MM-dd"));
  }

  for (let bi = 0; bi < batches.length; bi++) {
    const batchId = batches[bi];
    const roster = studentIds.filter((s) => s.batch === batchId);
    const coach = batchDefs[bi].coach;
    for (const date of sessionDates) {
      const session = await insert("attendance_sessions", {
        batch_id: batchId, session_date: date, marked_by: coach,
      });
      const records = roster.map((s, idx) => ({
        attendance_session_id: session.id,
        student_id: s.id,
        status: idx % 7 === 0 ? "absent" : idx % 11 === 0 ? "late" : "present",
      }));
      if (records.length) await db.from("attendance_records").insert(records);

      // Session reports for a few students per session.
      const reports = roster.slice(0, 3).map((s) => ({
        batch_id: batchId, student_id: s.id, coach_user_id: coach, session_date: date,
        data: { batting: 3 + (date.charCodeAt(9) % 3), bowling: 3, fielding: 4, fitness: 4, effort: 4 },
        note: null,
      }));
      if (reports.length) await db.from("session_reports").insert(reports);
    }
  }

  // Invoices for July 2026 — mix of paid and due.
  for (let i = 0; i < studentIds.length; i++) {
    const paid = i % 3 === 0;
    const invoice = await insert("invoices", {
      academy_id: academyId, student_id: studentIds[i].id, period_label: "Jul 2026",
      amount_paise: 200000, due_date: "2026-07-10", status: paid ? "paid" : "due",
    });
    if (paid) {
      await db.from("payments").insert({
        invoice_id: invoice.id, amount_paise: 200000, method: "upi",
        razorpay_payment_id: `demo_pay_${i}`, paid_at: "2026-07-03T10:00:00+05:30",
      });
    }
  }

  console.log("✓ Seed complete.");
  console.log("  Owner  +91 90000 00001 · Coaches …002 / …003 · Parent …010 (OTP 123456)");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
