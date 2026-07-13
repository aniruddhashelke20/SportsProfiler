"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getUserContext } from "@/lib/auth/context";
import { awardMilestoneSchema, deleteMilestoneSchema } from "@/lib/validators";

export type Result = { ok: true } | { ok: false; error: string };

/** Award an achievement badge to a student. RLS gates the insert to academy
 *  staff (owner or coach). */
export async function awardMilestoneAction(raw: unknown): Promise<Result> {
  const parsed = awardMilestoneSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const i = parsed.data;

  const ctx = await getUserContext();
  if (!ctx?.activeAcademyId) return { ok: false, error: "No active academy." };

  const supabase = createClient();
  const { error } = await supabase.from("milestones_log").insert({
    academy_id: ctx.activeAcademyId,
    student_id: i.studentId,
    title: i.title,
    awarded_by: ctx.user.id,
    awarded_on: i.awardedOn || undefined, // defaults to current_date in the DB
  });
  if (error) return { ok: false, error: error.message };

  revalidatePath(`/students/${i.studentId}`);
  revalidatePath("/home");
  return { ok: true };
}

/** Remove a badge. RLS restricts the delete to the academy owner. */
export async function deleteMilestoneAction(raw: unknown): Promise<Result> {
  const parsed = deleteMilestoneSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const supabase = createClient();
  const { error } = await supabase.from("milestones_log").delete().eq("id", parsed.data.milestoneId);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/students", "layout");
  return { ok: true };
}
