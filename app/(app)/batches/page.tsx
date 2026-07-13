import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getUserContext } from "@/lib/auth/context";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { formatSchedule } from "@/lib/format";

export const dynamic = "force-dynamic";

interface BatchRow {
  id: string;
  name: string;
  age_group: string | null;
  capacity: number | null;
  schedule: { days?: string[]; start_time?: string; end_time?: string } | null;
  enrollments: { count: number }[];
}

export default async function BatchesPage() {
  const ctx = await getUserContext();
  const isOwner = ctx?.activeRole === "owner";
  const supabase = createClient();
  const { data: batches } = await supabase
    .from("batches")
    .select("id, name, age_group, capacity, schedule, enrollments(count)")
    .order("name")
    .returns<BatchRow[]>();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Batches</h1>
        {isOwner && (
          <Link href="/batches/new">
            <Button size="sm"><Plus className="h-4 w-4" /> New</Button>
          </Link>
        )}
      </div>

      {!batches?.length ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No batches yet.
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-2">
          {batches.map((b) => {
            const enrolled = b.enrollments?.[0]?.count ?? 0;
            const inner = (
              <Card>
                <CardContent className="p-4">
                  <div className="flex items-center justify-between">
                    <p className="font-medium">{b.name}</p>
                    {b.age_group && (
                      <span className="rounded-full bg-secondary px-2.5 py-1 text-xs">{b.age_group}</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{formatSchedule(b.schedule)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {enrolled}{b.capacity ? ` / ${b.capacity}` : ""} enrolled
                  </p>
                </CardContent>
              </Card>
            );
            return (
              <li key={b.id}>{isOwner ? <Link href={`/batches/${b.id}`}>{inner}</Link> : inner}</li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
