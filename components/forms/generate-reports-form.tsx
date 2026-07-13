"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { generateMonthlyReportsAction } from "@/app/actions/reports";
import { generateReportsSchema } from "@/lib/validators";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { en } from "@/lib/i18n/en";

/** Default to last month — you compile a month once it's over. */
function lastMonth() {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return d.toISOString().slice(0, 7); // YYYY-MM
}

export function GenerateReportsForm({ academyId }: { academyId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [month, setMonth] = useState(lastMonth());

  function submit() {
    setError(null);
    setNote(null);
    const parsed = generateReportsSchema.safeParse({ academyId, month });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    start(async () => {
      const res = await generateMonthlyReportsAction(parsed.data);
      if (!res.ok) return setError(res.error);
      setNote(
        res.created === 0
          ? "Every active student already has a report for this month."
          : `Compiled ${res.created} report${res.created === 1 ? "" : "s"}.`,
      );
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label>{en.reports.reportMonth}</Label>
        <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
      <Button className="w-full" onClick={submit} disabled={pending}>
        {pending ? "Compiling…" : en.reports.compile}
      </Button>
    </div>
  );
}
