import { createClient } from "@/lib/supabase/server";
import { getUserContext } from "@/lib/auth/context";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AnnouncementForm } from "@/components/forms/announcement-form";
import { DeleteAnnouncementButton } from "@/components/forms/delete-announcement-button";
import { formatIST } from "@/lib/format";
import { en } from "@/lib/i18n/en";

export const dynamic = "force-dynamic";

interface AnnouncementRow {
  id: string;
  title: string;
  body: string | null;
  batch_id: string | null;
  created_at: string;
  batches: { name: string } | null;
}

export default async function AnnouncementsPage() {
  const ctx = await getUserContext();
  const isStaff = ctx?.activeRole === "owner" || ctx?.activeRole === "coach";
  const isOwner = ctx?.activeRole === "owner";
  const supabase = createClient();

  const { data } = await supabase
    .from("announcements")
    .select("id, title, body, batch_id, created_at, batches(name)")
    .order("created_at", { ascending: false })
    .returns<AnnouncementRow[]>();
  const announcements = data ?? [];

  // Staff need the batch list to scope a post; RLS keeps it to their academy.
  let batches: { id: string; name: string }[] = [];
  if (isStaff && ctx?.activeAcademyId) {
    const { data: b } = await supabase
      .from("batches")
      .select("id, name")
      .order("name")
      .returns<{ id: string; name: string }[]>();
    batches = b ?? [];
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{en.announcements.title}</h1>

      {isStaff && ctx?.activeAcademyId && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{en.announcements.post}</CardTitle>
          </CardHeader>
          <CardContent>
            <AnnouncementForm academyId={ctx.activeAcademyId} batches={batches} />
          </CardContent>
        </Card>
      )}

      {!announcements.length ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            {en.announcements.none}
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-2">
          {announcements.map((a) => (
            <li key={a.id}>
              <Card>
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">{a.title}</p>
                      {a.body && (
                        <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{a.body}</p>
                      )}
                    </div>
                    {isOwner && <DeleteAnnouncementButton announcementId={a.id} />}
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {a.batches?.name ?? en.announcements.wholeAcademy} · {formatIST(a.created_at, "d MMM")}
                  </p>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
