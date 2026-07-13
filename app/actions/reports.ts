"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  generateReportsSchema,
  saveReportSchema,
  publishReportSchema,
  sessionReportSchema,
} from "@/lib/validators";
import { SKILL_KEYS } from "@/lib/reports/skills";

export type Result = { ok: true } | { ok: false; error: string };

/** Compile the month's attendance into a draft monthly report per active
 *  student. Idempotent — a replay only adds students not yet compiled. */
export async function generateMonthlyReportsAction(
  raw: unknown,
): Promise<{ ok: true; created: number } | { ok: false; error: string }> {
  const parsed = generateReportsSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const i = parsed.data;

  const supabase = createClient();
  const { data, error } = await supabase.rpc("generate_monthly_reports", {
    _academy: i.academyId,
    _month: `${i.month}-01`,
  });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/reports");
  return { ok: true, created: (data as number) ?? 0 };
}

export async function saveReportAction(raw: unknown): Promise<Result> {
  const parsed = saveReportSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const i = parsed.data;

  const supabase = createClient();
  const { error } = await supabase
    .from("monthly_reports")
    .update({ coach_note: i.coachNote || null, next_focus: i.nextFocus || null, updated_at: new Date().toISOString() })
    .eq("id", i.reportId);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/reports");
  return { ok: true };
}

/** Coach (or owner) logs a per-session skill report for a student. Idempotent
 *  on (batch, student, date) — re-saving overwrites that day's report. RLS gates
 *  the write to a coach of the batch (own rows) or the batch's owner. */
export async function saveSessionReportAction(raw: unknown): Promise<Result> {
  const parsed = sessionReportSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const i = parsed.data;

  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: "Not signed in." };

  // Keep only known skill keys, so arbitrary data can't be written to jsonb.
  const data: Record<string, number> = {};
  for (const key of SKILL_KEYS) {
    if (typeof i.ratings[key] === "number") data[key] = i.ratings[key];
  }

  const { error } = await supabase.from("session_reports").upsert(
    {
      batch_id: i.batchId,
      student_id: i.studentId,
      session_date: i.sessionDate,
      coach_user_id: auth.user.id,
      data,
      note: i.note || null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "batch_id,student_id,session_date" },
  );
  if (error) return { ok: false, error: error.message };

  revalidatePath("/reports");
  revalidatePath(`/students/${i.studentId}`);
  return { ok: true };
}

/** Publish (or return to draft) a monthly report. Only published reports are
 *  visible to parents (enforced by RLS). */
export async function publishReportAction(raw: unknown): Promise<Result> {
  const parsed = publishReportSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const i = parsed.data;

  const supabase = createClient();
  const { error } = await supabase
    .from("monthly_reports")
    .update(
      i.publish
        ? { status: "published", published_at: new Date().toISOString() }
        : { status: "draft", published_at: null },
    )
    .eq("id", i.reportId);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/reports");
  return { ok: true };
}
