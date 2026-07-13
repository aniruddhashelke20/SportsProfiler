"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { markOverdueInvoicesAction } from "@/app/actions/fees";
import { markOverdueSchema } from "@/lib/validators";
import { Button } from "@/components/ui/button";
import { en } from "@/lib/i18n/en";

export function MarkOverdueForm({ academyId }: { academyId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  function submit() {
    setError(null);
    setNote(null);
    const parsed = markOverdueSchema.safeParse({ academyId });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    start(async () => {
      const res = await markOverdueInvoicesAction(parsed.data);
      if (!res.ok) return setError(res.error);
      setNote(
        res.updated === 0
          ? "No invoices are past due."
          : `Marked ${res.updated} invoice${res.updated === 1 ? "" : "s"} overdue.`,
      );
      router.refresh();
    });
  }

  return (
    <div className="space-y-2">
      {error && <p className="text-sm text-destructive">{error}</p>}
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
      <Button className="w-full" variant="outline" onClick={submit} disabled={pending}>
        {pending ? "Sweeping…" : en.fees.markOverdue}
      </Button>
    </div>
  );
}
