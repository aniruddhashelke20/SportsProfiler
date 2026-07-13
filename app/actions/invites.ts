"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { inviteCoachSchema, addStudentSchema, toE164 } from "@/lib/validators";
import { ACTIVE_ACADEMY_COOKIE, roleHome, type Role } from "@/lib/auth/context";
import { notify } from "@/lib/notify";

export type InviteResult =
  | { ok: true; token: string; link: string }
  | { ok: false; error: string };

function inviteLink(token: string): string {
  const base = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  return `${base}/invite/${token}`;
}

export async function inviteCoachAction(raw: unknown): Promise<InviteResult> {
  const parsed = inviteCoachSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const supabase = createClient();
  const { data, error } = await supabase.rpc("invite_coach", {
    _academy_id: parsed.data.academyId,
    _phone: toE164(parsed.data.phone),
  });
  if (error) return { ok: false, error: error.message };

  const token = (data as { token: string }).token;
  const link = inviteLink(token);
  await notify.sms(toE164(parsed.data.phone), `You've been invited to coach on CreaseOS: ${link}`);
  revalidatePath("/settings/staff");
  return { ok: true, token, link };
}

export async function addStudentAction(raw: unknown): Promise<InviteResult> {
  const parsed = addStudentSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const i = parsed.data;

  const supabase = createClient();
  const { data, error } = await supabase.rpc("add_student_with_guardian", {
    _academy_id: i.academyId,
    _student_name: i.studentName,
    _guardian_name: i.guardianName,
    _guardian_phone: toE164(i.guardianPhone),
    _relation: i.relation || null,
    _branch_id: i.branchId || null,
  });
  if (error) return { ok: false, error: error.message };

  const token = (data as { token: string }).token;
  const link = inviteLink(token);
  await notify.sms(
    toE164(i.guardianPhone),
    `Follow ${i.studentName}'s cricket progress on CreaseOS: ${link}`,
  );
  revalidatePath("/students");
  return { ok: true, token, link };
}

export async function acceptInviteAction(token: string): Promise<{ ok: false; error: string }> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/invite/${token}`);

  const { data, error } = await supabase.rpc("accept_invite", { _token: token });
  if (error) return { ok: false, error: error.message };

  const result = data as { academy_id: string; role: Role };
  cookies().set(ACTIVE_ACADEMY_COOKIE, result.academy_id, { sameSite: "lax", path: "/" });
  redirect(roleHome(result.role));
}
