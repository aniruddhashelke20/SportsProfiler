"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { studentEditSchema, enrollSchema } from "@/lib/validators";

export type Result = { ok: true } | { ok: false; error: string };

export async function updateStudentAction(raw: unknown): Promise<Result> {
  const parsed = studentEditSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const i = parsed.data;

  const supabase = createClient();
  const { error } = await supabase
    .from("students")
    .update({
      full_name: i.fullName,
      dob: i.dob || null,
      gender: i.gender || null,
      jersey_no: i.jerseyNo ?? null,
      batting_style: i.battingStyle || null,
      bowling_style: i.bowlingStyle || null,
      status: i.status,
      branch_id: i.branchId || null,
    })
    .eq("id", i.id);
  if (error) return { ok: false, error: error.message };

  revalidatePath(`/students/${i.id}`);
  revalidatePath("/students");
  return { ok: true };
}

export async function enrollAction(raw: unknown): Promise<Result> {
  const parsed = enrollSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const supabase = createClient();
  const { error } = await supabase
    .from("enrollments")
    .insert({ student_id: parsed.data.studentId, batch_id: parsed.data.batchId, status: "active" });
  if (error) {
    if (error.code === "23505") return { ok: false, error: "Already enrolled in this batch." };
    return { ok: false, error: error.message };
  }
  revalidatePath(`/students/${parsed.data.studentId}`);
  return { ok: true };
}

export async function unenrollAction(raw: unknown): Promise<Result> {
  const parsed = enrollSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const supabase = createClient();
  const { error } = await supabase
    .from("enrollments")
    .update({ status: "ended", end_date: new Date().toISOString().slice(0, 10) })
    .eq("student_id", parsed.data.studentId)
    .eq("batch_id", parsed.data.batchId)
    .eq("status", "active");
  if (error) return { ok: false, error: error.message };
  revalidatePath(`/students/${parsed.data.studentId}`);
  return { ok: true };
}

/** Persist the storage object path after a client-side photo upload. */
export async function setStudentPhotoAction(studentId: string, path: string): Promise<Result> {
  const supabase = createClient();
  const { error } = await supabase.from("students").update({ photo_url: path }).eq("id", studentId);
  if (error) return { ok: false, error: error.message };
  revalidatePath(`/students/${studentId}`);
  return { ok: true };
}
