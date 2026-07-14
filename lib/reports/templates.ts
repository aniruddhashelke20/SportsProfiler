import { SKILLS, RATING_MIN, RATING_MAX } from "@/lib/reports/skills";

/**
 * The kinds of field a session-report template can carry:
 *   - `rating_5` — the 1–5 skill score, the only pre-template type (DECISIONS
 *     #26/#33). Stored as a number and folded into the monthly skill averages.
 *   - `text` — a free-form per-session note. Stored as a string.
 *   - `tags` — a small set of chips (e.g. "good effort", "late"). Stored as a
 *     string array.
 * Only `rating_5` values fold into `monthly_reports.stats.skills` — the compile
 * filters to numeric jsonb values (migration 0019) — so `text`/`tags` are
 * per-session detail that never breaks the average.
 */
export type FieldType = "rating_5" | "text" | "tags";
export const FIELD_TYPES: FieldType[] = ["rating_5", "text", "tags"];
const isFieldType = (v: unknown): v is FieldType => FIELD_TYPES.includes(v as FieldType);

/**
 * A session-report field. Stored in `session_report_templates.fields` jsonb as
 * `{ key, label, type }`; the session logger renders one input per field by
 * `type` and writes `session_reports.data[key]`.
 */
export interface TemplateField {
  key: string;
  label: string;
  type: FieldType;
}

/** A stored session-report value: a 1–5 rating, a text note, or a tag list. */
export type FieldValue = number | string | string[];

/** The built-in set used when an academy hasn't defined a template (DECISIONS #26). */
export const DEFAULT_FIELDS: TemplateField[] = SKILLS.map((s) => ({
  key: s.key,
  label: s.label,
  type: "rating_5" as const,
}));

/** Normalize a template's stored `fields` jsonb into typed fields, dropping
 *  malformed entries and defaulting an unknown/absent `type` to `rating_5` (the
 *  pre-field-types shape, so old templates keep working). Falls back to the
 *  default set when absent or empty, so the capture flow always has a valid
 *  field list. */
export function resolveFields(fields: unknown): TemplateField[] {
  if (!Array.isArray(fields)) return DEFAULT_FIELDS;
  const out: TemplateField[] = [];
  for (const f of fields) {
    if (f && typeof f === "object") {
      const key = typeof (f as { key?: unknown }).key === "string" ? (f as { key: string }).key.trim() : "";
      const label = typeof (f as { label?: unknown }).label === "string" ? (f as { label: string }).label.trim() : "";
      const rawType = (f as { type?: unknown }).type;
      const type: FieldType = isFieldType(rawType) ? rawType : "rating_5";
      if (key && label) out.push({ key, label, type });
    }
  }
  return out.length ? out : DEFAULT_FIELDS;
}

export const fieldKeysOf = (fields: TemplateField[]): string[] => fields.map((f) => f.key);

/** Persisted shape for a field row. */
export const toStoredField = (f: TemplateField) => ({ key: f.key, label: f.label, type: f.type });

// Value bounds for text / tags fields.
export const TEXT_MAX = 500;
export const TAG_MAX = 40;
export const TAGS_MAX = 10;

/** Coerce a raw captured value to the clean value stored in
 *  `session_reports.data` for a field of the given type, or `undefined` to omit
 *  it (an out-of-range rating, empty text, or no tags). This is the single
 *  filter that keeps only well-typed, in-range values in the jsonb — the
 *  type-aware evolution of the "only defined keys" safety property (#26/#33). */
export function cleanFieldValue(type: FieldType, raw: unknown): FieldValue | undefined {
  if (type === "rating_5") {
    return typeof raw === "number" && Number.isInteger(raw) && raw >= RATING_MIN && raw <= RATING_MAX
      ? raw
      : undefined;
  }
  if (type === "text") {
    if (typeof raw !== "string") return undefined;
    const t = raw.trim().slice(0, TEXT_MAX);
    return t.length ? t : undefined;
  }
  // tags
  if (!Array.isArray(raw)) return undefined;
  const tags: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const t = item.trim().slice(0, TAG_MAX);
    if (t && !tags.includes(t)) tags.push(t);
    if (tags.length >= TAGS_MAX) break;
  }
  return tags.length ? tags : undefined;
}
