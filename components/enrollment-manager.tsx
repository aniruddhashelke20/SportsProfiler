"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { enrollAction, unenrollAction } from "@/app/actions/students";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";

export function EnrollmentManager({
  studentId,
  enrolled,
  allBatches,
}: {
  studentId: string;
  enrolled: { batchId: string; batchName: string }[];
  allBatches: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const enrolledIds = new Set(enrolled.map((e) => e.batchId));
  const available = allBatches.filter((b) => !enrolledIds.has(b.id));
  const [pick, setPick] = useState(available[0]?.id ?? "");

  function add() {
    if (!pick) return;
    setError(null);
    start(async () => {
      const res = await enrollAction({ studentId, batchId: pick });
      if (!res.ok) setError(res.error);
      else router.refresh();
    });
  }
  function remove(batchId: string) {
    setError(null);
    start(async () => {
      const res = await unenrollAction({ studentId, batchId });
      if (!res.ok) setError(res.error);
      else router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      {enrolled.length ? (
        <ul className="space-y-2">
          {enrolled.map((e) => (
            <li key={e.batchId} className="flex items-center justify-between rounded-md border p-3 text-sm">
              <span>{e.batchName}</span>
              <button
                onClick={() => remove(e.batchId)}
                disabled={pending}
                className="text-muted-foreground hover:text-destructive"
                aria-label={`Remove from ${e.batchName}`}
              >
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Not enrolled in any batch.</p>
      )}

      {available.length > 0 && (
        <div className="flex gap-2">
          <select
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            className="flex h-11 flex-1 rounded-md border border-input bg-background px-3 text-sm"
          >
            {available.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
          <Button size="sm" onClick={add} disabled={pending}>Enroll</Button>
        </div>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
