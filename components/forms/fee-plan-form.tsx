"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveFeePlanAction } from "@/app/actions/fees";
import { feePlanSchema } from "@/lib/validators";
import { rupeesToPaise } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { en } from "@/lib/i18n/en";

const PERIODS = [
  { value: "monthly", label: en.fees.monthly },
  { value: "quarterly", label: en.fees.quarterly },
  { value: "one_time", label: en.fees.oneTime },
] as const;

export function FeePlanForm({ academyId }: { academyId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [admission, setAdmission] = useState("");
  const [period, setPeriod] = useState<"monthly" | "quarterly" | "one_time">("monthly");

  function submit() {
    setError(null);
    const parsed = feePlanSchema.safeParse({
      academyId,
      name,
      amountPaise: amount ? rupeesToPaise(Number(amount)) : NaN,
      admissionFeePaise: admission ? rupeesToPaise(Number(admission)) : 0,
      period,
    });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    start(async () => {
      const res = await saveFeePlanAction(parsed.data);
      if (!res.ok) return setError(res.error);
      setName("");
      setAmount("");
      setAdmission("");
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label>{en.fees.planName}</Label>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Monthly" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>{en.fees.amount}</Label>
          <Input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="numeric" placeholder="2000" />
        </div>
        <div className="space-y-1.5">
          <Label>{en.fees.admissionFee}</Label>
          <Input value={admission} onChange={(e) => setAdmission(e.target.value)} inputMode="numeric" placeholder="5000" />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label>{en.fees.period}</Label>
        <select
          value={period}
          onChange={(e) => setPeriod(e.target.value as typeof period)}
          className="flex h-12 w-full rounded-md border border-input bg-background px-3 text-base"
        >
          {PERIODS.map((p) => (
            <option key={p.value} value={p.value}>{p.label}</option>
          ))}
        </select>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button className="w-full" onClick={submit} disabled={pending}>
        {pending ? "Saving…" : en.fees.newPlan}
      </Button>
    </div>
  );
}
