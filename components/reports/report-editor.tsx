"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveReportAction, publishReportAction } from "@/app/actions/reports";
import { saveReportSchema } from "@/lib/validators";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ReportStatsView, type ReportStats } from "@/components/reports/report-stats";
import { ReportBadges } from "@/components/reports/report-badges";
import { en } from "@/lib/i18n/en";

export interface EditableReport {
  id: string;
  studentName: string;
  monthLabel: string;
  status: "draft" | "published";
  coachNote: string;
  nextFocus: string;
  stats: ReportStats;
  badges: string[];
}

/** Owner-facing report: stats + editable note/next-focus + publish toggle. */
export function ReportEditor({ report }: { report: EditableReport }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [coachNote, setCoachNote] = useState(report.coachNote);
  const [nextFocus, setNextFocus] = useState(report.nextFocus);

  const published = report.status === "published";
  const dirty = coachNote !== report.coachNote || nextFocus !== report.nextFocus;

  function save() {
    setError(null);
    setSaved(false);
    const parsed = saveReportSchema.safeParse({ reportId: report.id, coachNote, nextFocus });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    start(async () => {
      const res = await saveReportAction(parsed.data);
      if (!res.ok) return setError(res.error);
      setSaved(true);
      router.refresh();
    });
  }

  function togglePublish() {
    setError(null);
    start(async () => {
      const res = await publishReportAction({ reportId: report.id, publish: !published });
      if (!res.ok) return setError(res.error);
      router.refresh();
    });
  }

  return (
    <Card>
      <CardContent className="space-y-4 p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-medium">{report.studentName}</p>
            <p className="text-xs text-muted-foreground">{report.monthLabel}</p>
          </div>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
              published ? "bg-emerald-100 text-emerald-700" : "bg-muted text-muted-foreground"
            }`}
          >
            {published ? en.reports.published : en.reports.draft}
          </span>
        </div>

        <ReportStatsView stats={report.stats} />
        <ReportBadges titles={report.badges} />

        <div className="space-y-1.5">
          <Label>{en.reports.coachNote}</Label>
          <textarea
            value={coachNote}
            onChange={(e) => { setCoachNote(e.target.value); setSaved(false); }}
            placeholder={en.reports.coachNotePlaceholder}
            rows={2}
            className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-base"
          />
        </div>
        <div className="space-y-1.5">
          <Label>{en.reports.nextFocus}</Label>
          <textarea
            value={nextFocus}
            onChange={(e) => { setNextFocus(e.target.value); setSaved(false); }}
            placeholder={en.reports.nextFocusPlaceholder}
            rows={2}
            className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-base"
          />
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}
        {saved && !dirty && <p className="text-sm text-muted-foreground">Saved.</p>}

        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={save} disabled={pending || !dirty}>
            {en.reports.saveNote}
          </Button>
          <Button
            className="flex-1"
            variant={published ? "ghost" : "default"}
            onClick={togglePublish}
            disabled={pending}
          >
            {published ? en.reports.unpublish : en.reports.publish}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
