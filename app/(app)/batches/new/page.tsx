import { redirect } from "next/navigation";
import { getUserContext } from "@/lib/auth/context";
import { getBranches, getCoaches } from "@/lib/data";
import { BatchForm } from "@/components/forms/batch-form";
import { Card, CardContent } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function NewBatchPage() {
  const ctx = await getUserContext();
  if (!ctx || ctx.activeRole !== "owner") redirect("/");
  const academyId = ctx.activeAcademyId!;
  const [branches, coaches] = await Promise.all([getBranches(academyId), getCoaches(academyId)]);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">New batch</h1>
      <Card>
        <CardContent className="pt-5">
          <BatchForm academyId={academyId} branches={branches} coaches={coaches} />
        </CardContent>
      </Card>
    </div>
  );
}
