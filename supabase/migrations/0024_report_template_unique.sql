-- 0024 — One report template per academy (M4).
--
-- session_report_templates (0007) + its RLS (0013: staff read, owner write)
-- exist but had no app surface — the session logger used a hard-coded skill set
-- (DECISIONS #26). Wiring per-academy fields in, the capture flow needs a single
-- authoritative template per academy. This unique key makes "save the academy's
-- template" a clean upsert (on conflict do update) and guarantees the resolver
-- reads exactly one row. An academy with no row falls back to the default set.
alter table session_report_templates
  add constraint session_report_templates_academy_uniq unique (academy_id);
