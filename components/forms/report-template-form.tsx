"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { saveReportTemplateAction, resetReportTemplateAction } from "@/app/actions/templates";
import { reportTemplateSchema } from "@/lib/validators";
import { FIELD_TYPES, type TemplateField, type FieldType } from "@/lib/reports/templates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { en } from "@/lib/i18n/en";

function slugify(label: string) {
  return label.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
}

interface Props {
  academyId: string;
  initialName: string;
  initialFields: TemplateField[];
  /** Whether a custom template already exists (enables Reset to default). */
  hasCustom: boolean;
}

export function ReportTemplateForm({ academyId, initialName, initialFields, hasCustom }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [name, setName] = useState(initialName);
  const [fields, setFields] = useState<TemplateField[]>(initialFields);

  const setField = (idx: number, patch: Partial<TemplateField>) =>
    setFields((fs) => fs.map((f, i) => (i === idx ? { ...f, ...patch } : f)));
  const removeField = (idx: number) => setFields((fs) => fs.filter((_, i) => i !== idx));
  const addField = () => setFields((fs) => [...fs, { key: "", label: "", type: "rating_5" }]);

  function save() {
    setError(null);
    setNote(null);
    // Derive a key from the label where the owner left it blank.
    const normalized = fields.map((f) => ({ key: f.key.trim() || slugify(f.label), label: f.label.trim(), type: f.type }));
    const parsed = reportTemplateSchema.safeParse({ academyId, name, fields: normalized });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    start(async () => {
      const res = await saveReportTemplateAction(parsed.data);
      if (!res.ok) return setError(res.error);
      setFields(parsed.data.fields);
      setNote(en.reportTemplate.saved);
      router.refresh();
    });
  }

  function reset() {
    setError(null);
    setNote(null);
    start(async () => {
      const res = await resetReportTemplateAction({ academyId });
      if (!res.ok) return setError(res.error);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label>{en.reportTemplate.nameLabel}</Label>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={en.reportTemplate.namePlaceholder} />
      </div>

      <div className="space-y-2">
        <Label>{en.reportTemplate.skillsLabel}</Label>
        {fields.map((f, idx) => (
          <div key={idx} className="flex items-center gap-2">
            <Input
              value={f.label}
              onChange={(e) => setField(idx, { label: e.target.value })}
              placeholder={en.reportTemplate.skillPlaceholder}
            />
            <select
              value={f.type}
              onChange={(e) => setField(idx, { type: e.target.value as FieldType })}
              aria-label={en.reportTemplate.typeLabel}
              className="h-10 shrink-0 rounded-md border border-input bg-background px-2 text-sm"
            >
              {FIELD_TYPES.map((t) => (
                <option key={t} value={t}>{en.reportTemplate.fieldTypes[t]}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => removeField(idx)}
              aria-label={en.reportTemplate.remove}
              className="shrink-0 text-muted-foreground hover:text-destructive"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={addField}
          className="flex items-center gap-1 text-sm text-primary"
        >
          <Plus className="h-4 w-4" /> {en.reportTemplate.addSkill}
        </button>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      {note && <p className="text-sm text-muted-foreground">{note}</p>}

      <Button className="w-full" onClick={save} disabled={pending}>
        {pending ? en.common.loading : en.reportTemplate.save}
      </Button>
      {hasCustom && (
        <Button variant="ghost" className="w-full text-muted-foreground" onClick={reset} disabled={pending}>
          {en.reportTemplate.reset}
        </Button>
      )}
    </div>
  );
}
