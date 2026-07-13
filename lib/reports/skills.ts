/**
 * The default coaching skill set rated on each session report. Ratings are
 * 1–5. Keys are stored in `session_reports.data` (e.g. { batting: 4, ... }) and
 * averaged into `monthly_reports.stats.skills` at compile time.
 *
 * This is a fixed set for now; the `session_report_templates` table exists so a
 * later slice can let owners customise the fields per academy (see DECISIONS).
 */
export const SKILLS = [
  { key: "batting", label: "Batting" },
  { key: "bowling", label: "Bowling" },
  { key: "fielding", label: "Fielding" },
  { key: "fitness", label: "Fitness" },
  { key: "attitude", label: "Attitude" },
] as const;

export type SkillKey = (typeof SKILLS)[number]["key"];

export const SKILL_KEYS = SKILLS.map((s) => s.key) as SkillKey[];

export const SKILL_LABEL: Record<string, string> = Object.fromEntries(
  SKILLS.map((s) => [s.key, s.label]),
);

export const RATING_MIN = 1;
export const RATING_MAX = 5;
