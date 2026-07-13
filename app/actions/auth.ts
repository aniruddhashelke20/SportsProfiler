"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { ACTIVE_ACADEMY_COOKIE } from "@/lib/auth/context";

export async function signOutAction() {
  const supabase = createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function setActiveAcademyAction(academyId: string) {
  cookies().set(ACTIVE_ACADEMY_COOKIE, academyId, { sameSite: "lax", path: "/" });
  redirect("/");
}
