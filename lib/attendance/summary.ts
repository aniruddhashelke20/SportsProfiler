/**
 * Pure helpers for the parent attendance calendar's month navigation and
 * per-month summary. No DB / React, so the month-scoping rules are unit-tested;
 * the page derives `attendanceMonths` for the chip nav and `monthSummary` for
 * the selected month.
 */

export type AttendanceStatus = "present" | "absent" | "late" | "excused";

export interface DatedStatus {
  date: string | null; // yyyy-MM-dd
  status: AttendanceStatus;
}

const monthOf = (d: string) => d.slice(0, 7); // yyyy-MM

/** Distinct months (yyyy-MM) present in the records, plus `always` (the current
 *  month, so it stays navigable even with no sessions yet), newest first. */
export function attendanceMonths(records: DatedStatus[], always: string): string[] {
  const set = new Set<string>([always]);
  for (const r of records) if (r.date) set.add(monthOf(r.date));
  return [...set].sort((a, b) => b.localeCompare(a));
}

/** Marks map + attended %/counts for a single month (yyyy-MM), scoping the
 *  percentage to that month's sessions (not all-time). "Attended" = present or
 *  late, matching the monthly report and the calendar dots. */
export function monthSummary(records: DatedStatus[], month: string) {
  const marks: Record<string, AttendanceStatus> = {};
  let present = 0;
  let total = 0;
  for (const r of records) {
    if (!r.date || monthOf(r.date) !== month) continue;
    marks[r.date] = r.status;
    total += 1;
    if (r.status === "present" || r.status === "late") present += 1;
  }
  const pct = total ? Math.round((present / total) * 100) : 0;
  return { marks, present, total, pct };
}
