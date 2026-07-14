"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { reportTemplateSchema, resetReportTemplateSchema } from "@/lib/validators";
import { toStoredField } from "@/lib/reports/templates";

export type Result = { ok: true } | { ok: false; error: string };

/** Owner defines the academy's session-report skill fields. One template per
 *  academy (0024 unique key) — upsert overwrites it. RLS gates to the owner. */
export async function saveReportTemplateAction(raw: unknown): Promise<Result> {
  const parsed = reportTemplateSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const i = parsed.data;

  const supabase = createClient();
  const { error } = await supabase.from("session_report_templates").upsert(
    {
      academy_id: i.academyId,
      name: i.name,
      fields: i.fields.map(toStoredField),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "academy_id" },
  );
  if (error) return { ok: false, error: error.message };

  revalidatePath("/reports/template");
  revalidatePath("/reports");
  return { ok: true };
}

/** Remove the academy's template, reverting the logger to the default skills. */
export async function resetReportTemplateAction(raw: unknown): Promise<Result> {
  const parsed = resetReportTemplateSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const supabase = createClient();
  const { error } = await supabase
    .from("session_report_templates")
    .delete()
    .eq("academy_id", parsed.data.academyId);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/reports/template");
  revalidatePath("/reports");
  return { ok: true };
}
