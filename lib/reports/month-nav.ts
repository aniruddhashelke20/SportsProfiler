/**
 * Month-navigation helpers for the reports list. Pure (no DB / React) so the
 * selection rules are unit-tested; the page renders chips from `monthsOf` and
 * filters to `resolveMonth`.
 */

/** Distinct `month` values across the reports, newest first (ISO date strings
 *  like "2026-07-01" sort correctly as strings). */
export function monthsOf<T extends { month: string }>(reports: T[]): string[] {
  const seen = new Set<string>();
  for (const r of reports) seen.add(r.month);
  return [...seen].sort((a, b) => b.localeCompare(a));
}

/** The month to show: the requested one when it exists in the list, otherwise
 *  the most recent. `null` when there are no reports at all. */
export function resolveMonth(months: string[], requested?: string): string | null {
  if (requested && months.includes(requested)) return requested;
  return months[0] ?? null;
}
