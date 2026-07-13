import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { UserPlus } from "lucide-react";
import { formatDateIST } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function StudentsPage() {
  const supabase = createClient();
  // RLS scopes this to the caller's academy automatically.
  const { data: students } = await supabase
    .from("students")
    .select("id, full_name, status, joined_on")
    .order("full_name");

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Students</h1>
        <Link href="/students/new">
          <Button size="sm">
            <UserPlus className="h-4 w-4" /> Add
          </Button>
        </Link>
      </div>

      {!students?.length ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <p className="text-sm text-muted-foreground">No students yet.</p>
            <Link href="/students/new">
              <Button>Add your first student</Button>
            </Link>
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-2">
          {students.map((s) => (
            <li key={s.id}>
              <Link href={`/students/${s.id}`}>
              <Card>
                <CardContent className="flex items-center justify-between p-4">
                  <div>
                    <p className="font-medium">{s.full_name}</p>
                    <p className="text-xs text-muted-foreground">
                      Joined {formatDateIST(s.joined_on)}
                    </p>
                  </div>
                  <span className="rounded-full bg-secondary px-2.5 py-1 text-xs capitalize">
                    {s.status}
                  </span>
                </CardContent>
              </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
