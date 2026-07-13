"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { batchSchema } from "@/lib/validators";

export type SaveResult = { ok: true; id: string } | { ok: false; error: string };

export async function saveBatchAction(raw: unknown): Promise<SaveResult> {
  const parsed = batchSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const i = parsed.data;

  const supabase = createClient();
  const payload = {
    academy_id: i.academyId,
    branch_id: i.branchId || null,
    name: i.name,
    age_group: i.ageGroup || null,
    capacity: i.capacity ?? null,
    schedule: i.schedule,
  };

  let batchId = i.id;
  if (batchId) {
    const { error } = await supabase.from("batches").update(payload).eq("id", batchId);
    if (error) return { ok: false, error: error.message };
  } else {
    const { data, error } = await supabase.from("batches").insert(payload).select("id").single();
    if (error) return { ok: false, error: error.message };
    batchId = data.id;
  }

  // Sync coach assignments (owner-only, enforced by RLS on batch_coaches).
  await supabase.from("batch_coaches").delete().eq("batch_id", batchId);
  if (i.coachUserIds.length) {
    const { error } = await supabase
      .from("batch_coaches")
      .insert(i.coachUserIds.map((coach_user_id) => ({ batch_id: batchId, coach_user_id })));
    if (error) return { ok: false, error: error.message };
  }

  revalidatePath("/batches");
  return { ok: true, id: batchId! };
}
