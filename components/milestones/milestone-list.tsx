"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Award, X } from "lucide-react";
import { deleteMilestoneAction } from "@/app/actions/milestones";
import { formatDateIST } from "@/lib/format";
import { en } from "@/lib/i18n/en";

export interface Milestone {
  id: string;
  title: string;
  awarded_on: string;
}

export function MilestoneList({ milestones, canDelete }: { milestones: Milestone[]; canDelete: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function remove(id: string) {
    start(async () => {
      await deleteMilestoneAction({ milestoneId: id });
      router.refresh();
    });
  }

  if (!milestones.length) {
    return <p className="text-sm text-muted-foreground">{en.milestones.none}</p>;
  }

  return (
    <ul className="space-y-2">
      {milestones.map((m) => (
        <li key={m.id} className="flex items-center gap-3 rounded-md border p-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600">
            <Award className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{m.title}</p>
            <p className="text-xs text-muted-foreground">{formatDateIST(m.awarded_on)}</p>
          </div>
          {canDelete && (
            <button
              type="button"
              onClick={() => remove(m.id)}
              disabled={pending}
              aria-label={en.milestones.remove}
              className="shrink-0 rounded-md p-1.5 text-muted-foreground hover:text-destructive"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
