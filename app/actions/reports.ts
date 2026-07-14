"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  generateReportsSchema,
  saveReportSchema,
  publishReportSchema,
  sessionReportSchema,
} from "@/lib/validators";
import { resolveFields, cleanFieldValue, type FieldValue } from "@/lib/reports/templates";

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

  // Resolve the allowed rating keys from the batch's academy template (falling
  // back to the default skill set), so only defined fields are written to jsonb.
  const { data: batch } = await supabase
    .from("batches")
    .select("academy_id")
    .eq("id", i.batchId)
    .single<{ academy_id: string }>();

  let fields = resolveFields(null); // default rating fields when no template
  let templateId: string | null = null;
  if (batch) {
    const { data: tpl } = await supabase
      .from("session_report_templates")
      .select("id, fields")
      .eq("academy_id", batch.academy_id)
      .maybeSingle<{ id: string; fields: unknown }>();
    if (tpl) {
      fields = resolveFields(tpl.fields);
      templateId = tpl.id;
    }
  }

  // Keep only defined keys, cleaned to the field's type, so arbitrary or
  // wrong-typed data can't be written to jsonb (DECISIONS #26/#33).
  const data: Record<string, FieldValue> = {};
  for (const f of fields) {
    const cleaned = cleanFieldValue(f.type, i.values[f.key]);
    if (cleaned !== undefined) data[f.key] = cleaned;
  }

  const { error } = await supabase.from("session_reports").upsert(
    {
      batch_id: i.batchId,
      student_id: i.studentId,
      session_date: i.sessionDate,
      coach_user_id: auth.user.id,
      template_id: templateId,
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
