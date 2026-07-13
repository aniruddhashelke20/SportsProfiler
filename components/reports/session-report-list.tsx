import { SKILLS } from "@/lib/reports/skills";
import { formatDateIST } from "@/lib/format";
import { en } from "@/lib/i18n/en";

export interface SessionReportItem {
  session_date: string;
  data: Record<string, number>;
  note: string | null;
  batchName: string | null;
}

/** Read-only timeline of a student's recent session reports (staff view). */
export function SessionReportList({ reports }: { reports: SessionReportItem[] }) {
  if (!reports.length) {
    return <p className="text-sm text-muted-foreground">{en.reports.noSessionReports}</p>;
  }
  return (
    <ul className="space-y-3">
      {reports.map((r, idx) => (
        <li key={`${r.session_date}-${idx}`} className="rounded-md border p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-medium">{formatDateIST(r.session_date)}</span>
            {r.batchName && <span className="text-xs text-muted-foreground">{r.batchName}</span>}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {SKILLS.filter((s) => typeof r.data?.[s.key] === "number").map((s) => (
              <span key={s.key} className="rounded-full bg-muted px-2 py-0.5 text-xs">
                {s.label} <span className="font-semibold text-primary">{r.data[s.key]}</span>
              </span>
            ))}
          </div>
          {r.note && <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{r.note}</p>}
        </li>
      ))}
    </ul>
  );
}
