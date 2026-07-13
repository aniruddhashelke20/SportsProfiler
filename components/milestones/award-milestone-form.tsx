"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { awardMilestoneAction } from "@/app/actions/milestones";
import { awardMilestoneSchema } from "@/lib/validators";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { en } from "@/lib/i18n/en";

/** Common badges — tapping one fills the title for a fast award. */
const SUGGESTIONS = ["First fifty", "Hat-trick", "Player of the match", "Best fielder", "Most improved"];

function today() {
  return new Date().toISOString().slice(0, 10);
}

export function AwardMilestoneForm({ studentId }: { studentId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [awardedOn, setAwardedOn] = useState(today());

  function award() {
    setError(null);
    const parsed = awardMilestoneSchema.safeParse({ studentId, title, awardedOn });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    start(async () => {
      const res = await awardMilestoneAction(parsed.data);
      if (!res.ok) return setError(res.error);
      setTitle("");
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setTitle(s)}
            className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:border-primary hover:text-primary"
          >
            {s}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <div className="space-y-1.5">
          <Label>{en.milestones.titleLabel}</Label>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={en.milestones.titlePlaceholder}
          />
        </div>
        <div className="space-y-1.5">
          <Label>{en.milestones.dateLabel}</Label>
          <Input type="date" value={awardedOn} max={today()} onChange={(e) => setAwardedOn(e.target.value)} />
        </div>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button className="w-full" onClick={award} disabled={pending || !title.trim()}>
        {pending ? "Awarding…" : en.milestones.awardButton}
      </Button>
    </div>
  );
}
