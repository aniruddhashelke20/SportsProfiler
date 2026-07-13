"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { announcementSchema, deleteAnnouncementSchema } from "@/lib/validators";

export type Result = { ok: true } | { ok: false; error: string };

/** Staff (owner or coach) post an academy- or batch-wide announcement. RLS gates
 *  the insert to staff of the academy and (0023) a batch within it. */
export async function createAnnouncementAction(raw: unknown): Promise<Result> {
  const parsed = announcementSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const i = parsed.data;

  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: "Not signed in." };

  const { error } = await supabase.from("announcements").insert({
    academy_id: i.academyId,
    batch_id: i.batchId || null,
    title: i.title,
    body: i.body || null,
    created_by: auth.user.id,
  });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/announcements");
  return { ok: true };
}

/** Remove an announcement. RLS gates the delete to the academy owner. */
export async function deleteAnnouncementAction(raw: unknown): Promise<Result> {
  const parsed = deleteAnnouncementSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const supabase = createClient();
  const { error } = await supabase
    .from("announcements")
    .delete()
    .eq("id", parsed.data.announcementId);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/announcements");
  return { ok: true };
}
