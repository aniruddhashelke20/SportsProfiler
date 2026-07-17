import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";
import { getUserContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { UserPlus, Users } from "lucide-react";
import { formatPaise, formatDateIST, IST } from "@/lib/format";
import { en } from "@/lib/i18n/en";

export const dynamic = "force-dynamic";

interface DashboardStats {
  active_students: number;
  collected_paise: number;
  outstanding_paise: number;
  overdue_count: number;
  attendance: { sessions: number; attended: number; pct: number | null };
  reports_published: number;
}

export default async function DashboardPage() {
  const ctx = await getUserContext();
  const supabase = createClient();
  const academyId = ctx?.activeAcademyId ?? "";

  // First of the current month in India time — the window for the money +
  // attendance + reports rollups.
  const month = formatInTimeZone(new Date(), IST, "yyyy-MM-01");

  const { data } = await supabase.rpc("dashboard_stats", {
    _academy: academyId,
    _month: month,
  });
  const stats = data as DashboardStats | null;

  const attendancePct = stats?.attendance.pct;

  return (
    <div className="space-y-5">
      <div className="flex items-baseline justify-between">
        <h1 className="text-xl font-semibold">{en.dashboard.title}</h1>
        <span className="text-sm text-muted-foreground">{formatDateIST(month, "MMMM yyyy")}</span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Stat label={en.dashboard.collected} value={formatPaise(stats?.collected_paise ?? 0)} />
        <Stat label={en.dashboard.outstanding} value={formatPaise(stats?.outstanding_paise ?? 0)} />
        <Stat label={en.dashboard.activeStudents} value={String(stats?.active_students ?? 0)} />
        <Stat
          label={en.dashboard.attendance}
          value={attendancePct == null ? en.dashboard.noData : `${attendancePct}%`}
        />
        <Stat
          label={en.dashboard.overdue}
          value={String(stats?.overdue_count ?? 0)}
          hint={en.dashboard.overdueInvoices}
        />
        <Stat label={en.dashboard.reportsPublished} value={String(stats?.reports_published ?? 0)} />
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium text-muted-foreground">{en.dashboard.quickActions}</p>
        <div className="grid grid-cols-1 gap-2">
          <Link href="/students/new">
            <Button variant="outline" className="w-full justify-start">
              <UserPlus className="h-5 w-5" /> {en.dashboard.addStudent}
            </Button>
          </Link>
          <Link href="/settings/staff">
            <Button variant="outline" className="w-full justify-start">
              <Users className="h-5 w-5" /> {en.dashboard.inviteCoach}
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="mt-1 text-xl font-bold tabular-nums">{value}</p>
        {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}
