import { getUserContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { formatInTimeZone } from "date-fns-tz";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GenerateReportsForm } from "@/components/forms/generate-reports-form";
import { ReportEditor, type EditableReport } from "@/components/reports/report-editor";
import { ReportStatsView, type ReportStats } from "@/components/reports/report-stats";
import {
  SessionReportLogger,
  type LoggerBatch,
  type ExistingReport,
} from "@/components/reports/session-report-logger";
import { resolveFields, type FieldValue } from "@/lib/reports/templates";
import { IST, formatDateIST } from "@/lib/format";
import { en } from "@/lib/i18n/en";

export const dynamic = "force-dynamic";

interface ReportRow {
  id: string;
  student_id: string;
  month: string;
  status: "draft" | "published";
  coach_note: string | null;
  next_focus: string | null;
  stats: ReportStats;
  students: { full_name: string } | null;
}

const monthLabel = (month: string) => formatDateIST(month, "MMMM yyyy");

export default async function ReportsPage() {
  const ctx = await getUserContext();
  const supabase = createClient();
  const isParent = ctx?.activeRole === "parent";
  const isOwner = ctx?.activeRole === "owner";

  // RLS scopes rows: staff see the whole academy; parents see only their own
  // children's published reports.
  const { data } = await supabase
    .from("monthly_reports")
    .select("id, student_id, month, status, coach_note, next_focus, stats, students(full_name)")
    .order("month", { ascending: false })
    .returns<ReportRow[]>();
  const reports = (data ?? [])
    .slice()
    .sort((a, b) =>
      b.month.localeCompare(a.month) ||
      (a.students?.full_name ?? "").localeCompare(b.students?.full_name ?? ""),
    );

  // -------- Parent: read-only published reports --------
  if (isParent) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold">{en.reports.title}</h1>
        {!reports.length ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-muted-foreground">
              {en.reports.noReportsParent}
            </CardContent>
          </Card>
        ) : (
          reports.map((r) => (
            <Card key={r.id}>
              <CardContent className="space-y-4 p-4">
                <div>
                  <p className="font-medium">{r.students?.full_name}</p>
                  <p className="text-xs text-muted-foreground">{monthLabel(r.month)}</p>
                </div>
                <ReportStatsView stats={r.stats} />
                {r.coach_note && (
                  <Note label={en.reports.coachNote} text={r.coach_note} />
                )}
                {r.next_focus && (
                  <Note label={en.reports.nextFocus} text={r.next_focus} />
                )}
              </CardContent>
            </Card>
          ))
        )}
      </div>
    );
  }

  // -------- Coach: log session reports (their batches) --------
  const coachLogger = ctx?.activeRole === "coach" ? await buildCoachLogger(ctx.user.id) : null;

  // A coach authors reports only for students in their own batches (matching the
  // 0025 RLS scope); the owner authors every report. Everyone else reads.
  const coachStudentIds = coachLogger
    ? new Set(coachLogger.batches.flatMap((b) => b.roster.map((st) => st.id)))
    : null;
  const canEdit = (r: ReportRow) => isOwner || (coachStudentIds?.has(r.student_id) ?? false);

  // The academy's session-report fields (its template, or the default skills).
  let loggerFields = resolveFields(null);
  if (coachLogger && ctx?.activeAcademyId) {
    const { data: tpl } = await supabase
      .from("session_report_templates")
      .select("fields")
      .eq("academy_id", ctx.activeAcademyId)
      .maybeSingle<{ fields: unknown }>();
    loggerFields = resolveFields(tpl?.fields ?? null);
  }

  // -------- Owner: compile + edit + publish. Coach: read-only monthly list. --------
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{en.reports.title}</h1>

      {coachLogger && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{en.reports.logSession}</CardTitle>
            <p className="text-sm text-muted-foreground">{en.reports.logSessionDesc}</p>
          </CardHeader>
          <CardContent>
            <SessionReportLogger
              batches={coachLogger.batches}
              today={coachLogger.today}
              fields={loggerFields}
              existing={coachLogger.existing}
            />
          </CardContent>
        </Card>
      )}

      {isOwner && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{en.reports.compile}</CardTitle>
            <p className="text-sm text-muted-foreground">{en.reports.compileDesc}</p>
          </CardHeader>
          <CardContent>
            <GenerateReportsForm academyId={ctx!.activeAcademyId!} />
          </CardContent>
        </Card>
      )}

      {!reports.length ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            {en.reports.noReports}
          </CardContent>
        </Card>
      ) : (
        <>
          {reports.some(canEdit) && (
            <p className="text-xs text-muted-foreground">{en.reports.publishedHint}</p>
          )}
          <div className="space-y-3">
            {reports.map((r) =>
              canEdit(r) ? (
                <ReportEditor key={r.id} report={toEditable(r)} />
              ) : (
                <ReadOnlyReportCard key={r.id} report={r} />
              ),
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Coach's batches (with active roster) + today's session reports, for the logger. */
async function buildCoachLogger(coachUserId: string) {
  const supabase = createClient();
  const today = formatInTimeZone(new Date(), IST, "yyyy-MM-dd");

  const { data: bc } = await supabase
    .from("batch_coaches").select("batch_id").eq("coach_user_id", coachUserId);
  const batchIds = (bc ?? []).map((r) => r.batch_id);
  const ids = batchIds.length ? batchIds : ["00000000-0000-0000-0000-000000000000"];

  const { data: batchRows } = await supabase
    .from("batches")
    .select("id, name, enrollments(status, students(id, full_name))")
    .in("id", ids)
    .order("name")
    .returns<{
      id: string; name: string;
      enrollments: { status: string; students: { id: string; full_name: string } | null }[];
    }[]>();

  const batches: LoggerBatch[] = (batchRows ?? []).map((b) => ({
    id: b.id,
    name: b.name,
    roster: b.enrollments
      .filter((e) => e.status === "active" && e.students)
      .map((e) => ({ id: e.students!.id, name: e.students!.full_name }))
      .sort((a, z) => a.name.localeCompare(z.name)),
  }));

  const { data: reportRows } = await supabase
    .from("session_reports")
    .select("batch_id, student_id, data, note")
    .in("batch_id", ids)
    .eq("session_date", today)
    .returns<{ batch_id: string; student_id: string; data: Record<string, FieldValue>; note: string | null }[]>();

  const existing: Record<string, ExistingReport> = {};
  for (const r of reportRows ?? []) {
    existing[`${r.batch_id}:${r.student_id}`] = { values: r.data ?? {}, note: r.note ?? "" };
  }

  return { batches, today, existing };
}

function toEditable(r: ReportRow): EditableReport {
  return {
    id: r.id,
    studentName: r.students?.full_name ?? "Student",
    monthLabel: monthLabel(r.month),
    status: r.status,
    coachNote: r.coach_note ?? "",
    nextFocus: r.next_focus ?? "",
    stats: r.stats,
  };
}

/** Staff-facing read-only report card (a coach viewing another coach's / another
 *  batch's student), matching the editor's header + stats layout. */
function ReadOnlyReportCard({ report: r }: { report: ReportRow }) {
  return (
    <Card>
      <CardContent className="space-y-4 p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-medium">{r.students?.full_name}</p>
            <p className="text-xs text-muted-foreground">{monthLabel(r.month)}</p>
          </div>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
              r.status === "published"
                ? "bg-emerald-100 text-emerald-700"
                : "bg-muted text-muted-foreground"
            }`}
          >
            {r.status === "published" ? en.reports.published : en.reports.draft}
          </span>
        </div>
        <ReportStatsView stats={r.stats} />
        {r.coach_note && <Note label={en.reports.coachNote} text={r.coach_note} />}
        {r.next_focus && <Note label={en.reports.nextFocus} text={r.next_focus} />}
      </CardContent>
    </Card>
  );
}

function Note({ label, text }: { label: string; text: string }) {
  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-0.5 whitespace-pre-wrap text-sm">{text}</p>
    </div>
  );
}
