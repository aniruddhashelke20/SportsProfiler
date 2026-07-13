import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { en } from "@/lib/i18n/en";
import { SKILLS, RATING_MAX } from "@/lib/reports/skills";

export interface ReportStats {
  sessions: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  attendance_pct: number;
  prev_attendance_pct: number | null;
  delta_pct: number | null;
  skills?: Record<string, number> | null;
  sessions_rated?: number | null;
}

/** Attendance headline (big %, delta vs last month) + present/absent/late row.
 *  Presentational — shared by the owner editor and the parent read view. */
export function ReportStatsView({ stats }: { stats: ReportStats }) {
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <span className="text-sm text-muted-foreground">{en.reports.attendance}</span>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-bold text-primary">{stats.attendance_pct}%</span>
          <Delta value={stats.delta_pct} />
        </div>
      </div>
      <div className="grid grid-cols-4 gap-2 text-center">
        <Stat label={en.reports.sessions} value={stats.sessions} />
        <Stat label={en.reports.present} value={stats.present} />
        <Stat label={en.reports.absent} value={stats.absent} />
        <Stat label={en.reports.late} value={stats.late} />
      </div>
      <SkillBars skills={stats.skills} ratedCount={stats.sessions_rated ?? 0} />
    </div>
  );
}

/** Per-skill average bars, shown only when the month has rated sessions. */
function SkillBars({ skills, ratedCount }: { skills?: Record<string, number> | null; ratedCount: number }) {
  const rated = SKILLS.filter((s) => skills && typeof skills[s.key] === "number");
  if (!rated.length) return null;
  return (
    <div className="space-y-2 border-t pt-3">
      <p className="text-xs text-muted-foreground">
        {en.reports.skills} · {ratedCount} {ratedCount === 1 ? en.reports.ratedSession : en.reports.ratedSessions}
      </p>
      {rated.map((s) => {
        const val = skills![s.key];
        return (
          <div key={s.key} className="flex items-center gap-2">
            <span className="w-16 shrink-0 text-xs text-muted-foreground">{s.label}</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary" style={{ width: `${(val / RATING_MAX) * 100}%` }} />
            </div>
            <span className="w-8 shrink-0 text-right text-xs font-medium tabular-nums">{val.toFixed(1)}</span>
          </div>
        );
      })}
    </div>
  );
}

function Delta({ value }: { value: number | null }) {
  if (value === null) return null;
  if (value === 0) {
    return (
      <span className="flex items-center text-xs text-muted-foreground">
        <Minus className="h-3.5 w-3.5" /> {en.reports.vsLastMonth}
      </span>
    );
  }
  const up = value > 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`flex items-center text-xs font-medium ${up ? "text-emerald-600" : "text-destructive"}`}>
      <Icon className="h-3.5 w-3.5" />
      {up ? "+" : ""}{value}
    </span>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md bg-muted/50 py-2">
      <p className="text-base font-semibold">{value}</p>
      <p className="text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}
