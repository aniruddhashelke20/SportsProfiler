"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { assignFeePlanAction } from "@/app/actions/fees";
import { assignFeeSchema } from "@/lib/validators";
import { rupeesToPaise } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { en } from "@/lib/i18n/en";

interface Props {
  students: { id: string; full_name: string }[];
  plans: { id: string; name: string }[];
}

function currentMonth() {
  return new Date().toISOString().slice(0, 7); // YYYY-MM
}

export function AssignFeeForm({ students, plans }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [studentId, setStudentId] = useState(students[0]?.id ?? "");
  const [feePlanId, setFeePlanId] = useState(plans[0]?.id ?? "");
  const [discount, setDiscount] = useState("");
  const [startMonth, setStartMonth] = useState(currentMonth());

  function submit() {
    setError(null);
    const parsed = assignFeeSchema.safeParse({
      studentId,
      feePlanId,
      discountPaise: discount ? rupeesToPaise(Number(discount)) : 0,
      startMonth,
    });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    start(async () => {
      const res = await assignFeePlanAction(parsed.data);
      if (!res.ok) return setError(res.error);
      setDiscount("");
      router.refresh();
    });
  }

  if (!students.length || !plans.length) {
    return (
      <p className="text-sm text-muted-foreground">
        {plans.length ? "Add an active student first." : "Create a fee plan first."}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label>Student</Label>
        <select
          value={studentId}
          onChange={(e) => setStudentId(e.target.value)}
          className="flex h-12 w-full rounded-md border border-input bg-background px-3 text-base"
        >
          {students.map((s) => (
            <option key={s.id} value={s.id}>{s.full_name}</option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label>Plan</Label>
        <select
          value={feePlanId}
          onChange={(e) => setFeePlanId(e.target.value)}
          className="flex h-12 w-full rounded-md border border-input bg-background px-3 text-base"
        >
          {plans.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>{en.fees.discount}</Label>
          <Input value={discount} onChange={(e) => setDiscount(e.target.value)} inputMode="numeric" placeholder="0" />
        </div>
        <div className="space-y-1.5">
          <Label>{en.fees.startMonth}</Label>
          <Input type="month" value={startMonth} onChange={(e) => setStartMonth(e.target.value)} />
        </div>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button className="w-full" onClick={submit} disabled={pending}>
        {pending ? "Saving…" : en.fees.assignPlan}
      </Button>
    </div>
  );
}
