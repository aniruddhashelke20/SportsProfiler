"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { deleteAnnouncementAction } from "@/app/actions/announcements";
import { en } from "@/lib/i18n/en";

export function DeleteAnnouncementButton({ announcementId }: { announcementId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function remove() {
    start(async () => {
      await deleteAnnouncementAction({ announcementId });
      router.refresh();
    });
  }

  return (
    <button
      onClick={remove}
      disabled={pending}
      aria-label={en.announcements.remove}
      className="text-muted-foreground hover:text-destructive disabled:opacity-50"
    >
      <X className="h-4 w-4" />
    </button>
  );
}
