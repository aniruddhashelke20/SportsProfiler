import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { UserPlus } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function MyBatchesPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Batches the coach is assigned to (RLS also enforces academy scope).
  const { data: assignments } = await supabase
    .from("batch_coaches")
    .select("batches(id, name, age_group)")
    .eq("coach_user_id", user?.id ?? "")
    .returns<{ batches: { id: string; name: string; age_group: string | null } | null }[]>();

  const batches = (assignments ?? []).map((a) => a.batches).filter(Boolean);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">My batches</h1>
        <Link href="/students/new">
          <Button size="sm" variant="outline">
            <UserPlus className="h-4 w-4" /> Add student
          </Button>
        </Link>
      </div>

      {!batches.length ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            You&apos;re not assigned to any batches yet. Ask your academy owner to add you.
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-2">
          {batches.map((b) => (
            <li key={b!.id}>
              <Card>
                <CardContent className="flex items-center justify-between p-4">
                  <div>
                    <p className="font-medium">{b!.name}</p>
                    {b!.age_group && (
                      <p className="text-xs text-muted-foreground">{b!.age_group}</p>
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground">Attendance → M2</span>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
