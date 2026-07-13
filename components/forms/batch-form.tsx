"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveBatchAction } from "@/app/actions/batches";
import { batchSchema, WEEK_DAYS, type WeekDay } from "@/lib/validators";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

const DAY_LABEL: Record<WeekDay, string> = {
  mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun",
};

export interface BatchFormProps {
  academyId: string;
  branches: { id: string; name: string }[];
  coaches: { id: string; name: string }[];
  initial?: {
    id: string;
    name: string;
    ageGroup: string;
    capacity: string;
    branchId: string;
    schedule: { days: WeekDay[]; start_time: string; end_time: string };
    coachUserIds: string[];
  };
}

export function BatchForm({ academyId, branches, coaches, initial }: BatchFormProps) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(initial?.name ?? "");
  const [ageGroup, setAgeGroup] = useState(initial?.ageGroup ?? "");
  const [capacity, setCapacity] = useState(initial?.capacity ?? "");
  const [branchId, setBranchId] = useState(initial?.branchId ?? branches[0]?.id ?? "");
  const [days, setDays] = useState<WeekDay[]>(initial?.schedule.days ?? ["mon", "wed", "fri"]);
  const [startTime, setStartTime] = useState(initial?.schedule.start_time ?? "17:00");
  const [endTime, setEndTime] = useState(initial?.schedule.end_time ?? "18:30");
  const [coachIds, setCoachIds] = useState<string[]>(initial?.coachUserIds ?? []);

  const toggleDay = (d: WeekDay) =>
    setDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));
  const toggleCoach = (id: string) =>
    setCoachIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  function submit() {
    setError(null);
    const parsed = batchSchema.safeParse({
      id: initial?.id,
      academyId,
      branchId,
      name,
      ageGroup,
      capacity: capacity ? Number(capacity) : undefined,
      schedule: { days, start_time: startTime, end_time: endTime },
      coachUserIds: coachIds,
    });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    start(async () => {
      const res = await saveBatchAction(parsed.data);
      if (!res.ok) setError(res.error);
      else router.push("/batches");
    });
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label>Batch name</Label>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Junior (U-14)" autoFocus />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Age group</Label>
          <Input value={ageGroup} onChange={(e) => setAgeGroup(e.target.value)} placeholder="U-14" />
        </div>
        <div className="space-y-1.5">
          <Label>Capacity</Label>
          <Input value={capacity} onChange={(e) => setCapacity(e.target.value)} inputMode="numeric" placeholder="20" />
        </div>
      </div>

      {branches.length > 0 && (
        <div className="space-y-1.5">
          <Label>Branch</Label>
          <select
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            className="flex h-12 w-full rounded-md border border-input bg-background px-3 text-base"
          >
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </div>
      )}

      <div className="space-y-2">
        <Label>Days</Label>
        <div className="flex flex-wrap gap-2">
          {WEEK_DAYS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => toggleDay(d)}
              className={cn(
                "h-11 w-12 rounded-md border text-sm font-medium transition-colors",
                days.includes(d)
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background text-muted-foreground",
              )}
            >
              {DAY_LABEL[d]}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Start time</Label>
          <Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>End time</Label>
          <Input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
        </div>
      </div>

      {coaches.length > 0 && (
        <div className="space-y-2">
          <Label>Coaches</Label>
          <div className="space-y-1.5">
            {coaches.map((c) => (
              <label
                key={c.id}
                className="flex items-center gap-3 rounded-md border p-3 text-sm"
              >
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-[hsl(var(--primary))]"
                  checked={coachIds.includes(c.id)}
                  onChange={() => toggleCoach(c.id)}
                />
                {c.name}
              </label>
            ))}
          </div>
        </div>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button className="w-full" onClick={submit} disabled={pending}>
        {pending ? "Saving…" : initial ? "Save changes" : "Create batch"}
      </Button>
    </div>
  );
}
