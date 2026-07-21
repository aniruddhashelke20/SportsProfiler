"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { generateInvoicesAction } from "@/app/actions/fees";
import { generateInvoicesSchema } from "@/lib/validators";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { en } from "@/lib/i18n/en";

function currentMonth() {
  return new Date().toISOString().slice(0, 7); // YYYY-MM
}

/** Default due date = 10th of the billed month. */
function defaultDue(month: string) {
  return `${month}-10`;
}

export interface FormBatch {
  id: string;
  name: string;
}

export function GenerateInvoicesForm({
  academyId,
  batches = [],
}: {
  academyId: string;
  batches?: FormBatch[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [month, setMonth] = useState(currentMonth());
  const [dueDate, setDueDate] = useState(defaultDue(currentMonth()));
  const [batchId, setBatchId] = useState("");
  const [prorate, setProrate] = useState(false);

  function onMonthChange(m: string) {
    setMonth(m);
    setDueDate(defaultDue(m));
  }

  function submit() {
    setError(null);
    setNote(null);
    const parsed = generateInvoicesSchema.safeParse({
      academyId,
      periodMonth: month,
      dueDate,
      batchId,
      prorate,
    });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    start(async () => {
      const res = await generateInvoicesAction(parsed.data);
      if (!res.ok) return setError(res.error);
      setNote(
        res.created === 0
          ? "All students are already billed for this month."
          : `Created ${res.created} invoice${res.created === 1 ? "" : "s"}.`,
      );
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>{en.fees.billMonth}</Label>
          <Input type="month" value={month} onChange={(e) => onMonthChange(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>{en.fees.dueDate}</Label>
          <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>
      </div>
      {batches.length > 0 && (
        <div className="space-y-1.5">
          <Label>{en.fees.batch}</Label>
          <select
            value={batchId}
            onChange={(e) => setBatchId(e.target.value)}
            className="flex h-12 w-full rounded-md border border-input bg-background px-3 text-base"
          >
            <option value="">{en.fees.allBatches}</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </div>
      )}
      <label className="flex items-start gap-2.5">
        <input
          type="checkbox"
          checked={prorate}
          onChange={(e) => setProrate(e.target.checked)}
          className="mt-1 h-4 w-4"
        />
        <span className="text-sm">
          {en.fees.prorate}
          <span className="block text-xs text-muted-foreground">{en.fees.prorateDesc}</span>
        </span>
      </label>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
      <Button className="w-full" onClick={submit} disabled={pending}>
        {pending ? "Generating…" : en.fees.generate}
      </Button>
    </div>
  );
}
