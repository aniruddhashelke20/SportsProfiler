"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { saveSessionReportAction } from "@/app/actions/reports";
import { sessionReportSchema } from "@/lib/validators";
import { RATING_MIN, RATING_MAX } from "@/lib/reports/skills";
import { TAGS_MAX, type TemplateField, type FieldValue } from "@/lib/reports/templates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { en } from "@/lib/i18n/en";

export interface LoggerBatch {
  id: string;
  name: string;
  roster: { id: string; name: string }[];
}

export interface ExistingReport {
  values: Record<string, FieldValue>;
  note: string;
}

interface Props {
  batches: LoggerBatch[];
  today: string;
  /** The academy's report fields (its template, or the default rating set). */
  fields: TemplateField[];
  /** Existing reports for `today`, keyed `${batchId}:${studentId}`. */
  existing: Record<string, ExistingReport>;
}

export function SessionReportLogger({ batches, today, fields, existing }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [batchId, setBatchId] = useState(batches[0]?.id ?? "");
  const [date, setDate] = useState(today);
  const [studentId, setStudentId] = useState("");
  const [values, setValues] = useState<Record<string, FieldValue>>({});
  const [note, setNote] = useState("");

  const roster = useMemo(
    () => batches.find((b) => b.id === batchId)?.roster ?? [],
    [batches, batchId],
  );

  const setValue = (key: string, value: FieldValue) => {
    setValues((v) => ({ ...v, [key]: value }));
    setSaved(false);
  };

  /** Prefill from an existing same-day report (only today's are loaded). */
  function loadExisting(nextBatch: string, nextStudent: string, nextDate: string) {
    const prior = nextDate === today ? existing[`${nextBatch}:${nextStudent}`] : undefined;
    setValues(prior?.values ?? {});
    setNote(prior?.note ?? "");
    setSaved(false);
    setError(null);
  }

  function pickStudent(id: string) {
    setStudentId(id);
    loadExisting(batchId, id, date);
  }

  function pickBatch(id: string) {
    setBatchId(id);
    setStudentId("");
    setValues({});
    setNote("");
    setSaved(false);
  }

  function pickDate(d: string) {
    setDate(d);
    if (studentId) loadExisting(batchId, studentId, d);
  }

  function save() {
    setError(null);
    setSaved(false);
    const parsed = sessionReportSchema.safeParse({
      batchId,
      studentId,
      sessionDate: date,
      values,
      note,
    });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    start(async () => {
      const res = await saveSessionReportAction(parsed.data);
      if (!res.ok) return setError(res.error);
      setSaved(true);
      router.refresh();
    });
  }

  if (!batches.length) {
    return <p className="text-sm text-muted-foreground">You have no batches to report on yet.</p>;
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>{en.reports.batch}</Label>
          <select
            value={batchId}
            onChange={(e) => pickBatch(e.target.value)}
            className="flex h-12 w-full rounded-md border border-input bg-background px-3 text-base"
          >
            {batches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label>{en.reports.date}</Label>
          <Input type="date" value={date} max={today} onChange={(e) => pickDate(e.target.value)} />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label>{en.reports.student}</Label>
        <select
          value={studentId}
          onChange={(e) => pickStudent(e.target.value)}
          className="flex h-12 w-full rounded-md border border-input bg-background px-3 text-base"
        >
          <option value="">{en.reports.selectStudent}</option>
          {roster.map((st) => (
            <option key={st.id} value={st.id}>{st.name}</option>
          ))}
        </select>
      </div>

      {studentId && (
        <>
          <div className="space-y-3 rounded-md border p-3">
            {fields.map((field) => (
              <FieldRow
                key={field.key}
                field={field}
                value={values[field.key]}
                onChange={(v) => setValue(field.key, v)}
              />
            ))}
          </div>

          <div className="space-y-1.5">
            <Label>{en.reports.note}</Label>
            <textarea
              value={note}
              onChange={(e) => { setNote(e.target.value); setSaved(false); }}
              placeholder={en.reports.notePlaceholder}
              rows={2}
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-base"
            />
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}
          {saved && <p className="text-sm text-muted-foreground">Saved.</p>}

          <Button className="w-full" onClick={save} disabled={pending}>
            {pending ? "Saving…" : en.reports.saveReport}
          </Button>
        </>
      )}
    </div>
  );
}

/** One capture control per field, rendered by the field's type. */
function FieldRow({
  field,
  value,
  onChange,
}: {
  field: TemplateField;
  value: FieldValue | undefined;
  onChange: (v: FieldValue) => void;
}) {
  if (field.type === "text") {
    return (
      <div className="space-y-1.5">
        <span className="text-sm">{field.label}</span>
        <textarea
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          rows={2}
          className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-base"
        />
      </div>
    );
  }

  if (field.type === "tags") {
    return (
      <div className="space-y-1.5">
        <span className="text-sm">{field.label}</span>
        <TagsInput value={Array.isArray(value) ? value : []} onChange={onChange} />
      </div>
    );
  }

  // rating_5
  const current = typeof value === "number" ? value : undefined;
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-sm">{field.label}</span>
      <div className="flex gap-1">
        {Array.from({ length: RATING_MAX - RATING_MIN + 1 }, (_, i) => RATING_MIN + i).map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            className={`h-9 w-9 rounded-md border text-sm font-medium transition-colors ${
              current === n ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground"
            }`}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Comma/Enter-to-add chips, each removable. Caps at TAGS_MAX. */
function TagsInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [draft, setDraft] = useState("");

  const add = (raw: string) => {
    const tag = raw.trim();
    if (tag && !value.includes(tag) && value.length < TAGS_MAX) onChange([...value, tag]);
    setDraft("");
  };

  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((tag) => (
            <span key={tag} className="flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-sm">
              {tag}
              <button
                type="button"
                onClick={() => onChange(value.filter((t) => t !== tag))}
                aria-label={en.reportTemplate.remove}
                className="text-muted-foreground hover:text-destructive"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <Input
        value={draft}
        onChange={(e) => {
          const v = e.target.value;
          if (v.endsWith(",")) add(v.slice(0, -1));
          else setDraft(v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); add(draft); }
        }}
        placeholder={en.reports.tagsPlaceholder}
        disabled={value.length >= TAGS_MAX}
      />
    </div>
  );
}
