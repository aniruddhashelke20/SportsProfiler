import { createClient } from "@/lib/supabase/server";

/** Branches in an academy (for form selects). RLS scopes to members. */
export async function getBranches(academyId: string) {
  const supabase = createClient();
  const { data } = await supabase
    .from("branches")
    .select("id, name")
    .eq("academy_id", academyId)
    .order("name");
  return (data ?? []) as { id: string; name: string }[];
}

/** Coaches in an academy as { id, name } (user_roles ⋈ profiles). */
export async function getCoaches(academyId: string) {
  const supabase = createClient();
  const { data } = await supabase
    .from("user_roles")
    .select("user_id, profiles(full_name, phone)")
    .eq("academy_id", academyId)
    .eq("role", "coach")
    .returns<{ user_id: string; profiles: { full_name: string | null; phone: string | null } | null }[]>();
  return (data ?? []).map((r) => ({
    id: r.user_id,
    name: r.profiles?.full_name?.trim() || r.profiles?.phone || "Coach",
  }));
}

export interface FeePlan {
  id: string;
  name: string;
  amount_paise: number;
  period: "monthly" | "quarterly" | "one_time";
  admission_fee_paise: number;
}

/** Fee plans in an academy (owner only via RLS). */
export async function getFeePlans(academyId: string): Promise<FeePlan[]> {
  const supabase = createClient();
  const { data } = await supabase
    .from("fee_plans")
    .select("id, name, amount_paise, period, admission_fee_paise")
    .eq("academy_id", academyId)
    .order("amount_paise")
    .returns<FeePlan[]>();
  return data ?? [];
}

export interface StudentFeeRow {
  id: string;
  full_name: string;
  planName: string | null;
  discountPaise: number;
}

/** Active students with their most recent fee-plan assignment (for the owner
 *  assignment screen). Newest assignment per student wins. */
export async function getStudentsWithFees(academyId: string): Promise<StudentFeeRow[]> {
  const supabase = createClient();
  const { data } = await supabase
    .from("students")
    .select("id, full_name, student_fee_assignments(discount_paise, start_month, fee_plans(name))")
    .eq("academy_id", academyId)
    .eq("status", "active")
    .order("full_name")
    .returns<
      {
        id: string;
        full_name: string;
        student_fee_assignments: {
          discount_paise: number;
          start_month: string;
          fee_plans: { name: string } | null;
        }[];
      }[]
    >();
  return (data ?? []).map((s) => {
    const latest = [...(s.student_fee_assignments ?? [])].sort((a, b) =>
      b.start_month.localeCompare(a.start_month),
    )[0];
    return {
      id: s.id,
      full_name: s.full_name,
      planName: latest?.fee_plans?.name ?? null,
      discountPaise: latest?.discount_paise ?? 0,
    };
  });
}
