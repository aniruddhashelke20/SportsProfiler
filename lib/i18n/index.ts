import { en, type Dictionary } from "./en";

export type Locale = "en" | "hi";

// Ship English. `hi` falls back to `en` until the Hindi dictionary lands.
const dictionaries: Record<Locale, Dictionary> = {
  en,
  hi: en,
};

export function getDictionary(locale: Locale = "en"): Dictionary {
  return dictionaries[locale] ?? en;
}

/** Interpolate {placeholders} in a copy string. */
export function t(template: string, vars?: Record<string, string>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`);
}

export { en };
export type { Dictionary };
