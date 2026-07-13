import { getUserContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { formatInTimeZone } from "date-fns-tz";
import { IST } from "@/lib/format";
import { AttendanceMarker, type Batch } from "@/components/attendance/attendance-marker";
import { AttendanceCalendar } from "@/components/attendance/attendance-calendar";
import { Card, CardContent } from "@/components/ui/card";

export const dynamic = "force-dynamic";

type Status = "present" | "absent" | "late" | "excused";

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: { student?: string };
}) {
  const ctx = await getUserContext();
  const supabase = createClient();
  const today = formatInTimeZone(new Date(), IST, "yyyy-MM-dd");

  // -------- Parent: read-only calendar of their child's attendance --------
  if (ctx?.activeRole === "parent") {
    const { data: children } = await supabase
      .from("students").select("id, full_name").order("full_name")
      .returns<{ id: string; full_name: string }[]>();
    const childId = searchParams.student || children?.[0]?.id;
    const child = children?.find((c) => c.id === childId);

    const { data: records } = await supabase
      .from("attendance_records")
      .select("status, attendance_sessions(session_date)")
      .eq("student_id", childId ?? "")
      .returns<{ status: Status; attendance_sessions: { session_date: string } | null }[]>();

    const marks: Record<string, Status> = {};
    let present = 0;
    for (const r of records ?? []) {
      const d = r.attendance_sessions?.session_date;
      if (d) marks[d] = r.status;
      if (r.status === "present" || r.status === "late") present++;
    }
    const total = records?.length ?? 0;
    const pct = total ? Math.round((present / total) * 100) : 0;
    const [y, m] = today.split("-").map(Number);

    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold">Attendance</h1>
        {children && children.length > 1 && (
          <div className="flex gap-2 overflow-x-auto">
            {children.map((c) => (
              <a
                key={c.id}
                href={`/attendance?student=${c.id}`}
                className={`whitespace-nowrap rounded-full border px-3 py-1 text-sm ${c.id === childId ? "bg-primary text-primary-foreground" : ""}`}
              >
                {c.full_name}
              </a>
            ))}
          </div>
        )}
        <Card>
          <CardContent className="p-5">
            <div className="mb-4 flex items-baseline justify-between">
              <span className="text-sm text-muted-foreground">{child?.full_name}</span>
              <span className="text-2xl font-bold text-primary">{pct}%</span>
            </div>
            <AttendanceCalendar marks={marks} month={{ year: y, month0: m - 1 }} />
            <p className="mt-3 text-xs text-muted-foreground">
              {present} of {total} sessions attended.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // -------- Coach / owner: fast marking UI --------
  let batchIds: string[] = [];
  if (ctx?.activeRole === "coach") {
    const { data } = await supabase
      .from("batch_coaches").select("batch_id").eq("coach_user_id", ctx.user.id);
    batchIds = (data ?? []).map((r) => r.batch_id);
  } else {
    const { data } = await supabase
      .from("batches").select("id").eq("academy_id", ctx?.activeAcademyId ?? "");
    batchIds = (data ?? []).map((r) => r.id);
  }

  const { data: batchRows } = await supabase
    .from("batches")
    .select("id, name, enrollments(status, students(id, full_name))")
    .in("id", batchIds.length ? batchIds : ["00000000-0000-0000-0000-000000000000"])
    .order("name")
    .returns<{
      id: string; name: string;
      enrollments: { status: string; students: { id: string; full_name: string } | null }[];
    }[]>();

  const batches: Batch[] = (batchRows ?? []).map((b) => ({
    id: b.id,
    name: b.name,
    roster: b.enrollments
      .filter((e) => e.status === "active" && e.students)
      .map((e) => ({ id: e.students!.id, name: e.students!.full_name }))
      .sort((a, z) => a.name.localeCompare(z.name)),
  }));

  const { data: sessions } = await supabase
    .from("attendance_sessions")
    .select("batch_id, attendance_records(student_id, status)")
    .in("batch_id", batchIds.length ? batchIds : ["00000000-0000-0000-0000-000000000000"])
    .eq("session_date", today)
    .returns<{ batch_id: string; attendance_records: { student_id: string; status: Status }[] }[]>();

  const initialMarks: Record<string, Record<string, "present" | "absent" | "late">> = {};
  for (const s of sessions ?? []) {
    initialMarks[s.batch_id] = {};
    for (const r of s.attendance_records) {
      if (r.status !== "excused") initialMarks[s.batch_id][r.student_id] = r.status;
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Attendance</h1>
      <AttendanceMarker batches={batches} today={today} initialMarks={initialMarks} />
    </div>
  );
}
