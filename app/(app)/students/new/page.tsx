import { redirect } from "next/navigation";
import { getUserContext } from "@/lib/auth/context";
import { AddStudentForm } from "@/components/forms/add-student-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function NewStudentPage() {
  const ctx = await getUserContext();
  // Owners and coaches may add students.
  if (!ctx || (ctx.activeRole !== "owner" && ctx.activeRole !== "coach")) redirect("/");

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Add a student</h1>
      <Card>
        <CardHeader>
          <CardTitle>Student &amp; guardian</CardTitle>
          <CardDescription>
            We&apos;ll create the student and send the guardian an invite link to follow their
            progress.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AddStudentForm academyId={ctx.activeAcademyId!} />
        </CardContent>
      </Card>
    </div>
  );
}
