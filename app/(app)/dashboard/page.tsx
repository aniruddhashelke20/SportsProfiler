import Link from "next/link";
import { getUserContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { UserPlus, Users } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const ctx = await getUserContext();
  const supabase = createClient();
  const academyId = ctx?.activeAcademyId ?? "";

  const [{ count: students }, { count: batches }, { count: coaches }] = await Promise.all([
    supabase.from("students").select("*", { count: "exact", head: true }).eq("academy_id", academyId),
    supabase.from("batches").select("*", { count: "exact", head: true }).eq("academy_id", academyId),
    supabase.from("user_roles").select("*", { count: "exact", head: true }).eq("academy_id", academyId).eq("role", "coach"),
  ]);

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-semibold">Dashboard</h1>

      <div className="grid grid-cols-3 gap-3">
        <Stat label="Students" value={students ?? 0} />
        <Stat label="Batches" value={batches ?? 0} />
        <Stat label="Coaches" value={coaches ?? 0} />
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium text-muted-foreground">Quick actions</p>
        <div className="grid grid-cols-1 gap-2">
          <Link href="/students/new">
            <Button variant="outline" className="w-full justify-start">
              <UserPlus className="h-5 w-5" /> Add a student
            </Button>
          </Link>
          <Link href="/settings/staff">
            <Button variant="outline" className="w-full justify-start">
              <Users className="h-5 w-5" /> Invite a coach
            </Button>
          </Link>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Attendance, fees and reports arrive in the next milestones.
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card>
      <CardContent className="p-4 text-center">
        <p className="text-2xl font-bold">{value}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </CardContent>
    </Card>
  );
}
