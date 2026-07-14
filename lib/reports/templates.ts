import { SKILLS } from "@/lib/reports/skills";

/**
 * A session-report rating field. Stored in `session_report_templates.fields`
 * jsonb as `{ key, label, type: 'rating_5' }`; the session logger renders one
 * 1–5 row per field and writes `session_reports.data[key]`.
 */
export interface RatingField {
  key: string;
  label: string;
}

/** The built-in set used when an academy hasn't defined a template (DECISIONS #26). */
export const DEFAULT_FIELDS: RatingField[] = SKILLS.map((s) => ({ key: s.key, label: s.label }));

/** Normalize a template's stored `fields` jsonb into rating fields, dropping
 *  malformed entries. Falls back to the default set when absent or empty, so the
 *  capture flow always has a valid field list. */
export function resolveRatingFields(fields: unknown): RatingField[] {
  if (!Array.isArray(fields)) return DEFAULT_FIELDS;
  const out: RatingField[] = [];
  for (const f of fields) {
    if (f && typeof f === "object") {
      const key = typeof (f as { key?: unknown }).key === "string" ? (f as { key: string }).key.trim() : "";
      const label = typeof (f as { label?: unknown }).label === "string" ? (f as { label: string }).label.trim() : "";
      if (key && label) out.push({ key, label });
    }
  }
  return out.length ? out : DEFAULT_FIELDS;
}

export const ratingKeysOf = (fields: RatingField[]): string[] => fields.map((f) => f.key);

/** Persisted shape for a field row (adds the reserved `type` discriminator). */
export const toStoredField = (f: RatingField) => ({ key: f.key, label: f.label, type: "rating_5" as const });
