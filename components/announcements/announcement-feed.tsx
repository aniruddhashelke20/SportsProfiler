import { Card, CardContent } from "@/components/ui/card";
import { formatIST } from "@/lib/format";
import { en } from "@/lib/i18n/en";

export interface FeedAnnouncement {
  id: string;
  title: string;
  body: string | null;
  created_at: string;
  batches: { name: string } | null;
}

/** Compact, read-only announcement list for the parent home feed. */
export function AnnouncementFeed({ announcements }: { announcements: FeedAnnouncement[] }) {
  if (!announcements.length) return null;

  return (
    <Card>
      <CardContent className="p-4">
        <p className="mb-3 text-xs font-medium text-muted-foreground">{en.announcements.title}</p>
        <ul className="space-y-3">
          {announcements.map((a) => (
            <li key={a.id} className="border-l-2 border-primary/40 pl-3">
              <p className="text-sm font-medium">{a.title}</p>
              {a.body && (
                <p className="mt-0.5 whitespace-pre-wrap text-sm text-muted-foreground">{a.body}</p>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                {a.batches?.name ?? en.announcements.wholeAcademy} · {formatIST(a.created_at, "d MMM")}
              </p>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
