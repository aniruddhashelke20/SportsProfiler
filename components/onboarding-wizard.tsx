"use client";

import { useState, useTransition } from "react";
import { createAcademyAction } from "@/app/actions/onboarding";
import { onboardingSchema } from "@/lib/validators";
import { en } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const STEPS = [en.onboarding.stepAcademy, en.onboarding.stepBranch, en.onboarding.stepBatch];

export function OnboardingWizard() {
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [form, setForm] = useState({
    academyName: "",
    city: "",
    academyPhone: "",
    branchName: "",
    branchAddress: "",
    batchName: "",
    ageGroup: "",
    capacity: "",
  });

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  function next() {
    setError(null);
    if (step === 0 && (!form.academyName.trim() || !form.city.trim()))
      return setError("Academy name and city are required.");
    if (step === 1 && !form.branchName.trim()) return setError("Branch name is required.");
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  function submit() {
    setError(null);
    const parsed = onboardingSchema.safeParse({
      ...form,
      capacity: form.capacity ? Number(form.capacity) : undefined,
    });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    startTransition(async () => {
      const res = await createAcademyAction(parsed.data);
      if (res && !res.ok) setError(res.error);
    });
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>{en.onboarding.title}</CardTitle>
        <div className="mt-3 flex gap-1.5">
          {STEPS.map((_, i) => (
            <div
              key={i}
              className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-primary" : "bg-secondary"}`}
            />
          ))}
        </div>
        <p className="pt-2 text-sm text-muted-foreground">
          Step {step + 1} of {STEPS.length} · {STEPS[step]}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {step === 0 && (
          <>
            <Field label={en.onboarding.academyName}>
              <Input value={form.academyName} onChange={set("academyName")} autoFocus />
            </Field>
            <Field label={en.onboarding.city}>
              <Input value={form.city} onChange={set("city")} />
            </Field>
            <Field label={en.onboarding.academyPhone}>
              <Input value={form.academyPhone} onChange={set("academyPhone")} inputMode="numeric" />
            </Field>
          </>
        )}
        {step === 1 && (
          <>
            <Field label={en.onboarding.branchName}>
              <Input value={form.branchName} onChange={set("branchName")} autoFocus />
            </Field>
            <Field label={en.onboarding.branchAddress}>
              <Input value={form.branchAddress} onChange={set("branchAddress")} />
            </Field>
          </>
        )}
        {step === 2 && (
          <>
            <Field label={en.onboarding.batchName}>
              <Input value={form.batchName} onChange={set("batchName")} autoFocus />
            </Field>
            <Field label={en.onboarding.ageGroup}>
              <Input value={form.ageGroup} onChange={set("ageGroup")} placeholder="U-14" />
            </Field>
            <Field label={en.onboarding.capacity}>
              <Input value={form.capacity} onChange={set("capacity")} inputMode="numeric" />
            </Field>
          </>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="flex gap-2 pt-2">
          {step > 0 && (
            <Button variant="outline" onClick={() => setStep((s) => s - 1)} disabled={pending}>
              {en.common.back}
            </Button>
          )}
          {step < STEPS.length - 1 ? (
            <Button className="flex-1" onClick={next}>
              {en.common.next}
            </Button>
          ) : (
            <Button className="flex-1" onClick={submit} disabled={pending}>
              {pending ? en.onboarding.creating : en.onboarding.finish}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}
