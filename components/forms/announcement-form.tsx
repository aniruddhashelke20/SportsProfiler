"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createAnnouncementAction } from "@/app/actions/announcements";
import { announcementSchema } from "@/lib/validators";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { en } from "@/lib/i18n/en";

interface Props {
  academyId: string;
  batches: { id: string; name: string }[];
}

export function AnnouncementForm({ academyId, batches }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [batchId, setBatchId] = useState(""); // "" = whole academy

  function submit() {
    setError(null);
    const parsed = announcementSchema.safeParse({ academyId, batchId, title, body });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    start(async () => {
      const res = await createAnnouncementAction(parsed.data);
      if (!res.ok) return setError(res.error);
      setTitle("");
      setBody("");
      setBatchId("");
      router.refresh();
    });
  }

  const selectClass = "flex h-12 w-full rounded-md border border-input bg-background px-3 text-base";

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label>{en.announcements.titleLabel}</Label>
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={en.announcements.titlePlaceholder}
        />
      </div>
      <div className="space-y-1.5">
        <Label>{en.announcements.messageLabel}</Label>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={en.announcements.messagePlaceholder}
          rows={3}
          className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-base"
        />
      </div>
      <div className="space-y-1.5">
        <Label>{en.announcements.audienceLabel}</Label>
        <select
          value={batchId}
          onChange={(e) => setBatchId(e.target.value)}
          className={selectClass}
        >
          <option value="">{en.announcements.wholeAcademy}</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button className="w-full" onClick={submit} disabled={pending}>
        {pending ? en.announcements.posting : en.announcements.postButton}
      </Button>
    </div>
  );
}
