"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateStudentAction } from "@/app/actions/students";
import { studentEditSchema } from "@/lib/validators";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface StudentEditFormProps {
  branches: { id: string; name: string }[];
  initial: {
    id: string;
    fullName: string;
    dob: string;
    gender: string;
    jerseyNo: string;
    battingStyle: string;
    bowlingStyle: string;
    status: "active" | "paused" | "left";
    branchId: string;
  };
}

export function StudentEditForm({ branches, initial }: StudentEditFormProps) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [f, setF] = useState(initial);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF((p) => ({ ...p, [k]: e.target.value }));

  function submit() {
    setError(null);
    setSaved(false);
    const parsed = studentEditSchema.safeParse({ ...f, jerseyNo: f.jerseyNo ? Number(f.jerseyNo) : undefined });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    start(async () => {
      const res = await updateStudentAction(parsed.data);
      if (!res.ok) setError(res.error);
      else {
        setSaved(true);
        router.refresh();
      }
    });
  }

  const selectClass = "flex h-12 w-full rounded-md border border-input bg-background px-3 text-base";

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label>Full name</Label>
        <Input value={f.fullName} onChange={set("fullName")} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Date of birth</Label>
          <Input type="date" value={f.dob} onChange={set("dob")} />
        </div>
        <div className="space-y-1.5">
          <Label>Jersey no.</Label>
          <Input value={f.jerseyNo} onChange={set("jerseyNo")} inputMode="numeric" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Batting style</Label>
          <Input value={f.battingStyle} onChange={set("battingStyle")} placeholder="Right-hand bat" />
        </div>
        <div className="space-y-1.5">
          <Label>Bowling style</Label>
          <Input value={f.bowlingStyle} onChange={set("bowlingStyle")} placeholder="Right-arm off" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Status</Label>
          <select value={f.status} onChange={set("status")} className={selectClass}>
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option value="left">Left</option>
          </select>
        </div>
        {branches.length > 0 && (
          <div className="space-y-1.5">
            <Label>Branch</Label>
            <select value={f.branchId} onChange={set("branchId")} className={selectClass}>
              <option value="">—</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      {saved && <p className="text-sm text-primary">Saved.</p>}
      <Button className="w-full" onClick={submit} disabled={pending}>
        {pending ? "Saving…" : "Save changes"}
      </Button>
    </div>
  );
}
