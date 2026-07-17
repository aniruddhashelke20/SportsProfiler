import { Award } from "lucide-react";
import { en } from "@/lib/i18n/en";

/** Achievement chips folded into a monthly report at compile time
 *  (monthly_reports.milestone_ids). Presentational — shared by the owner/coach
 *  editor, the staff read-only card, and the parent read view. Renders nothing
 *  when the month had no badges. */
export function ReportBadges({ titles }: { titles: string[] }) {
  if (!titles.length) return null;
  return (
    <div className="space-y-2 border-t pt-3">
      <p className="text-xs text-muted-foreground">{en.milestones.title}</p>
      <div className="flex flex-wrap gap-1.5">
        {titles.map((title, i) => (
          <span
            key={`${title}-${i}`}
            className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700"
          >
            <Award className="h-3 w-3" />
            {title}
          </span>
        ))}
      </div>
    </div>
  );
}
