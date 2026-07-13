import { redirect } from "next/navigation";
import { getUserContext } from "@/lib/auth/context";
import { AppShell } from "@/components/app-shell";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login");
  if (ctx.memberships.length === 0) redirect("/onboarding");
  if (!ctx.activeRole) redirect("/onboarding");

  const supabase = createClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("user_id", ctx.user.id)
    .maybeSingle();

  const userName =
    profile?.full_name?.trim() || ctx.user.phone || ctx.user.email || "You";

  return (
    <AppShell
      role={ctx.activeRole}
      memberships={ctx.memberships}
      activeAcademyId={ctx.activeAcademyId}
      userName={userName}
    >
      {children}
    </AppShell>
  );
}
