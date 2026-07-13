"use client";

import { useState, useTransition } from "react";
import { inviteCoachAction } from "@/app/actions/invites";
import { en } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function InviteCoachForm({ academyId }: { academyId: string }) {
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit() {
    setError(null);
    setLink(null);
    start(async () => {
      const res = await inviteCoachAction({ academyId, phone });
      if (!res.ok) setError(res.error);
      else {
        setLink(res.link);
        setPhone("");
      }
    });
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="coachPhone">{en.invite.coachPhone}</Label>
        <div className="flex items-center gap-2">
          <span className="flex h-12 items-center rounded-md border border-input px-3 text-sm text-muted-foreground">
            +91
          </span>
          <Input
            id="coachPhone"
            inputMode="numeric"
            placeholder="98765 43210"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>
      </div>
      <Button onClick={submit} disabled={pending} className="w-full">
        {pending ? en.common.loading : en.invite.sendInvite}
      </Button>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {link && (
        <div className="rounded-md bg-secondary p-3 text-sm">
          <p className="font-medium text-primary">{en.invite.inviteSent}</p>
          <p className="mt-1 break-all text-muted-foreground">{link}</p>
        </div>
      )}
    </div>
  );
}
