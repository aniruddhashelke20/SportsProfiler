import { notFound, redirect } from "next/navigation";
import { getUserContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { getBranches } from "@/lib/data";
import { StudentEditForm } from "@/components/forms/student-edit-form";
import { EnrollmentManager } from "@/components/enrollment-manager";
import { PhotoUpload } from "@/components/photo-upload";
import { SessionReportList, type SessionReportItem } from "@/components/reports/session-report-list";
import { AwardMilestoneForm } from "@/components/milestones/award-milestone-form";
import { MilestoneList, type Milestone } from "@/components/milestones/milestone-list";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { en } from "@/lib/i18n/en";

export const dynamic = "force-dynamic";

export default async function StudentDetailPage({ params }: { params: { id: string } }) {
  const ctx = await getUserContext();
  if (!ctx || (ctx.activeRole !== "owner" && ctx.activeRole !== "coach")) redirect("/");
  const isOwner = ctx.activeRole === "owner";
  const academyId = ctx.activeAcademyId!;
  const supabase = createClient();

  const { data: student } = await supabase
    .from("students")
    .select("id, full_name, dob, gender, jersey_no, batting_style, bowling_style, status, branch_id, photo_url")
    .eq("id", params.id)
    .maybeSingle<{
      id: string; full_name: string; dob: string | null; gender: string | null;
      jersey_no: number | null; batting_style: string | null; bowling_style: string | null;
      status: "active" | "paused" | "left"; branch_id: string | null; photo_url: string | null;
    }>();
  if (!student) notFound();

  const { data: enrollments } = await supabase
    .from("enrollments")
    .select("batch_id, batches(name)")
    .eq("student_id", student.id)
    .eq("status", "active")
    .returns<{ batch_id: string; batches: { name: string } | null }[]>();

  const { data: allBatches } = await supabase
    .from("batches").select("id, name").eq("academy_id", academyId).order("name");

  let photoUrl: string | null = null;
  if (student.photo_url) {
    const { data } = await supabase.storage.from("student-photos").createSignedUrl(student.photo_url, 3600);
    photoUrl = data?.signedUrl ?? null;
  }

  const { data: sessionReports } = await supabase
    .from("session_reports")
    .select("session_date, data, note, batches(name)")
    .eq("student_id", student.id)
    .order("session_date", { ascending: false })
    .limit(8)
    .returns<{ session_date: string; data: Record<string, number>; note: string | null; batches: { name: string } | null }[]>();
  const reports: SessionReportItem[] = (sessionReports ?? []).map((r) => ({
    session_date: r.session_date,
    data: r.data,
    note: r.note,
    batchName: r.batches?.name ?? null,
  }));

  const { data: milestones } = await supabase
    .from("milestones_log")
    .select("id, title, awarded_on")
    .eq("student_id", student.id)
    .order("awarded_on", { ascending: false })
    .returns<Milestone[]>();

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex items-center gap-4 p-5">
          <PhotoUpload
            academyId={academyId}
            studentId={student.id}
            initialUrl={photoUrl}
            fallback={student.full_name.charAt(0)}
          />
          <div>
            <h1 className="text-xl font-semibold">{student.full_name}</h1>
            <p className="text-sm capitalize text-muted-foreground">
              {student.status}
              {student.jersey_no ? ` · #${student.jersey_no}` : ""}
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Batches</CardTitle></CardHeader>
        <CardContent>
          {isOwner ? (
            <EnrollmentManager
              studentId={student.id}
              enrolled={(enrollments ?? []).map((e) => ({ batchId: e.batch_id, batchName: e.batches?.name ?? "Batch" }))}
              allBatches={allBatches ?? []}
            />
          ) : (
            <ul className="space-y-2 text-sm">
              {(enrollments ?? []).map((e) => (
                <li key={e.batch_id} className="rounded-md border p-3">{e.batches?.name}</li>
              ))}
              {!enrollments?.length && <p className="text-muted-foreground">Not enrolled in any batch.</p>}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{en.milestones.title}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <AwardMilestoneForm studentId={student.id} />
          <MilestoneList milestones={milestones ?? []} canDelete={isOwner} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{en.reports.coaching}</CardTitle></CardHeader>
        <CardContent>
          <SessionReportList reports={reports} />
        </CardContent>
      </Card>

      {isOwner && (
        <Card>
          <CardHeader><CardTitle>Details</CardTitle></CardHeader>
          <CardContent>
            <StudentEditForm
              branches={await getBranches(academyId)}
              initial={{
                id: student.id,
                fullName: student.full_name,
                dob: student.dob ?? "",
                gender: student.gender ?? "",
                jerseyNo: student.jersey_no ? String(student.jersey_no) : "",
                battingStyle: student.batting_style ?? "",
                bowlingStyle: student.bowling_style ?? "",
                status: student.status,
                branchId: student.branch_id ?? "",
              }}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
