import { createClient } from "@/lib/supabase/server";
import { Card, CardContent } from "@/components/ui/card";
import { MilestoneList, type Milestone } from "@/components/milestones/milestone-list";
import { AnnouncementFeed, type FeedAnnouncement } from "@/components/announcements/announcement-feed";
import { en } from "@/lib/i18n/en";

export const dynamic = "force-dynamic";

export default async function ParentHomePage() {
  const supabase = createClient();
  // RLS returns only the parent's own linked children (and their milestones).
  const { data: children } = await supabase
    .from("students")
    .select("id, full_name, status")
    .order("full_name");

  // Announcements the parent can see (academy-wide + their children's batches).
  const { data: announcements } = await supabase
    .from("announcements")
    .select("id, title, body, created_at, batches(name)")
    .order("created_at", { ascending: false })
    .limit(5)
    .returns<FeedAnnouncement[]>();

  const { data: badges } = await supabase
    .from("milestones_log")
    .select("id, student_id, title, awarded_on")
    .order("awarded_on", { ascending: false })
    .returns<(Milestone & { student_id: string })[]>();

  const byChild = new Map<string, Milestone[]>();
  for (const b of badges ?? []) {
    const list = byChild.get(b.student_id) ?? [];
    list.push({ id: b.id, title: b.title, awarded_on: b.awarded_on });
    byChild.set(b.student_id, list);
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Home</h1>

      <AnnouncementFeed announcements={announcements ?? []} />

      {!children?.length ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No children linked yet.
          </CardContent>
        </Card>
      ) : (
        children.map((c) => {
          const childBadges = byChild.get(c.id) ?? [];
          return (
            <Card key={c.id}>
              <CardContent className="space-y-4 p-4">
                <div className="flex items-center gap-4">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-secondary text-xl font-semibold">
                    {c.full_name.charAt(0)}
                  </div>
                  <div>
                    <p className="text-lg font-semibold">{c.full_name}</p>
                    <p className="text-sm capitalize text-muted-foreground">{c.status}</p>
                  </div>
                </div>
                {childBadges.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground">{en.milestones.title}</p>
                    <MilestoneList milestones={childBadges} canDelete={false} />
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })
      )}
    </div>
  );
}
