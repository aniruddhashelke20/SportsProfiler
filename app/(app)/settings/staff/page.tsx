import { redirect } from "next/navigation";
import { getUserContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { InviteCoachForm } from "@/components/forms/invite-coach-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function StaffPage() {
  const ctx = await getUserContext();
  if (!ctx || ctx.activeRole !== "owner") redirect("/");

  const supabase = createClient();
  const { data: coaches } = await supabase
    .from("user_roles")
    .select("user_id, profiles(full_name, phone)")
    .eq("academy_id", ctx.activeAcademyId!)
    .eq("role", "coach")
    .returns<{ user_id: string; profiles: { full_name: string | null; phone: string | null } | null }[]>();

  const { data: pending } = await supabase
    .from("invites")
    .select("id, phone, created_at")
    .eq("academy_id", ctx.activeAcademyId!)
    .eq("role", "coach")
    .eq("status", "pending");

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Staff</h1>

      <Card>
        <CardHeader>
          <CardTitle>Invite a coach</CardTitle>
        </CardHeader>
        <CardContent>
          <InviteCoachForm academyId={ctx.activeAcademyId!} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Coaches</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {coaches?.length ? (
            coaches.map((c) => (
              <div key={c.user_id} className="flex items-center justify-between text-sm">
                <span>{c.profiles?.full_name || "Coach"}</span>
                <span className="text-muted-foreground">{c.profiles?.phone}</span>
              </div>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">No coaches yet.</p>
          )}
          {pending?.map((p) => (
            <div key={p.id} className="flex items-center justify-between text-sm text-muted-foreground">
              <span>{p.phone}</span>
              <span className="rounded-full bg-secondary px-2 py-0.5 text-xs">Invited</span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
