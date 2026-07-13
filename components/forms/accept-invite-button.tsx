"use client";

import { useTransition, useState } from "react";
import { acceptInviteAction } from "@/app/actions/invites";
import { en } from "@/lib/i18n";
import { Button } from "@/components/ui/button";

export function AcceptInviteButton({ token }: { token: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-2">
      <Button
        className="w-full"
        size="lg"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await acceptInviteAction(token);
            if (res && !res.ok) setError(res.error);
          })
        }
      >
        {pending ? en.common.loading : en.invite.acceptInvite}
      </Button>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
