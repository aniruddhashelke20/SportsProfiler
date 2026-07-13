import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import type { User } from "@supabase/supabase-js";

export type Role = "owner" | "coach" | "parent";

const ROLE_RANK: Record<Role, number> = { owner: 3, coach: 2, parent: 1 };

export interface Membership {
  academyId: string;
  academyName: string;
  role: Role;
}

export interface UserContext {
  user: User;
  memberships: Membership[];
  /** The academy the user is currently acting in. */
  activeAcademyId: string | null;
  /** Highest-ranked role the user holds in the active academy. */
  activeRole: Role | null;
}

export const ACTIVE_ACADEMY_COOKIE = "active_academy";

/** Landing route for a role. */
export function roleHome(role: Role | null): string {
  switch (role) {
    case "owner":
      return "/dashboard";
    case "coach":
      return "/my-batches";
    case "parent":
      return "/home";
    default:
      return "/onboarding";
  }
}

/** Resolve the signed-in user and their roles across academies. Returns null
 *  when unauthenticated. Roles come from user_roles (never JWT claims). */
export async function getUserContext(): Promise<UserContext | null> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: rows } = await supabase
    .from("user_roles")
    .select("academy_id, role, academies(name)")
    .returns<{ academy_id: string; role: Role; academies: { name: string } | null }[]>();

  const memberships: Membership[] = (rows ?? []).map((r) => ({
    academyId: r.academy_id,
    academyName: r.academies?.name ?? "Academy",
    role: r.role,
  }));

  const cookieAcademy = cookies().get(ACTIVE_ACADEMY_COOKIE)?.value ?? null;
  const activeAcademyId =
    (cookieAcademy && memberships.some((m) => m.academyId === cookieAcademy)
      ? cookieAcademy
      : memberships[0]?.academyId) ?? null;

  const activeRole =
    memberships
      .filter((m) => m.academyId === activeAcademyId)
      .sort((a, b) => ROLE_RANK[b.role] - ROLE_RANK[a.role])[0]?.role ?? null;

  return { user, memberships, activeAcademyId, activeRole };
}
