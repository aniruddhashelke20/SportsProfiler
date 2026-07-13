import { notFound, redirect } from "next/navigation";
import { getUserContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { getBranches, getCoaches } from "@/lib/data";
import { BatchForm } from "@/components/forms/batch-form";
import { Card, CardContent } from "@/components/ui/card";
import type { WeekDay } from "@/lib/validators";

export const dynamic = "force-dynamic";

export default async function EditBatchPage({ params }: { params: { id: string } }) {
  const ctx = await getUserContext();
  if (!ctx || ctx.activeRole !== "owner") redirect("/");
  const academyId = ctx.activeAcademyId!;
  const supabase = createClient();

  const { data: batch } = await supabase
    .from("batches")
    .select("id, name, age_group, capacity, branch_id, schedule, batch_coaches(coach_user_id)")
    .eq("id", params.id)
    .maybeSingle<{
      id: string; name: string; age_group: string | null; capacity: number | null;
      branch_id: string | null;
      schedule: { days?: WeekDay[]; start_time?: string; end_time?: string } | null;
      batch_coaches: { coach_user_id: string }[];
    }>();

  if (!batch) notFound();
  const [branches, coaches] = await Promise.all([getBranches(academyId), getCoaches(academyId)]);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Edit batch</h1>
      <Card>
        <CardContent className="pt-5">
          <BatchForm
            academyId={academyId}
            branches={branches}
            coaches={coaches}
            initial={{
              id: batch.id,
              name: batch.name,
              ageGroup: batch.age_group ?? "",
              capacity: batch.capacity ? String(batch.capacity) : "",
              branchId: batch.branch_id ?? "",
              schedule: {
                days: batch.schedule?.days ?? ["mon", "wed", "fri"],
                start_time: batch.schedule?.start_time ?? "17:00",
                end_time: batch.schedule?.end_time ?? "18:30",
              },
              coachUserIds: batch.batch_coaches?.map((c) => c.coach_user_id) ?? [],
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
