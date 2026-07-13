"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { onboardingSchema } from "@/lib/validators";
import { ACTIVE_ACADEMY_COOKIE } from "@/lib/auth/context";

export type ActionResult = { ok: true } | { ok: false; error: string };

export async function createAcademyAction(raw: unknown): Promise<ActionResult> {
  const parsed = onboardingSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const i = parsed.data;

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "You are signed out. Please sign in again." };

  const { data, error } = await supabase.rpc("create_academy_with_owner", {
    _name: i.academyName,
    _city: i.city,
    _phone: i.academyPhone || null,
    _branch_name: i.branchName,
    _branch_address: i.branchAddress || null,
    _batch_name: i.batchName,
    _age_group: i.ageGroup || null,
    _capacity: i.capacity ?? null,
  });

  if (error) return { ok: false, error: error.message };

  const academyId = (data as { academy_id: string } | null)?.academy_id;
  if (academyId) {
    cookies().set(ACTIVE_ACADEMY_COOKIE, academyId, { httpOnly: false, sameSite: "lax", path: "/" });
  }
  redirect("/dashboard");
}
