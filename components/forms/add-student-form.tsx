"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addStudentAction } from "@/app/actions/invites";
import { en } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function AddStudentForm({ academyId }: { academyId: string }) {
  const router = useRouter();
  const [form, setForm] = useState({
    studentName: "",
    guardianName: "",
    guardianPhone: "",
    relation: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  function submit() {
    setError(null);
    setLink(null);
    start(async () => {
      const res = await addStudentAction({ academyId, ...form });
      if (!res.ok) setError(res.error);
      else {
        setLink(res.link);
        setForm({ studentName: "", guardianName: "", guardianPhone: "", relation: "" });
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label>Student&apos;s full name</Label>
        <Input value={form.studentName} onChange={set("studentName")} autoFocus />
      </div>
      <div className="space-y-1.5">
        <Label>{en.invite.guardianName}</Label>
        <Input value={form.guardianName} onChange={set("guardianName")} />
      </div>
      <div className="space-y-1.5">
        <Label>{en.invite.guardianPhone}</Label>
        <div className="flex items-center gap-2">
          <span className="flex h-12 items-center rounded-md border border-input px-3 text-sm text-muted-foreground">
            +91
          </span>
          <Input value={form.guardianPhone} onChange={set("guardianPhone")} inputMode="numeric" />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label>{en.invite.relation}</Label>
        <Input value={form.relation} onChange={set("relation")} placeholder="Father / Mother" />
      </div>
      <Button onClick={submit} disabled={pending} className="w-full">
        {pending ? en.common.loading : en.invite.addStudent}
      </Button>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {link && (
        <div className="rounded-md bg-secondary p-3 text-sm">
          <p className="font-medium text-primary">Student added · guardian invite ready</p>
          <p className="mt-1 break-all text-muted-foreground">{link}</p>
        </div>
      )}
    </div>
  );
}
