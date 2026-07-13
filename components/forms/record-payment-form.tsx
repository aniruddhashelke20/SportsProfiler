"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { recordPaymentAction, cancelInvoiceAction } from "@/app/actions/fees";
import { recordPaymentSchema } from "@/lib/validators";
import { rupeesToPaise } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { en } from "@/lib/i18n/en";

const METHODS = [
  { value: "cash", label: en.fees.cash },
  { value: "upi", label: en.fees.upi },
  { value: "card", label: en.fees.card },
  { value: "bank", label: en.fees.bank },
] as const;

interface Props {
  invoiceId: string;
  /** Remaining balance in paise, pre-filled as the amount received. */
  outstandingPaise: number;
  canCancel: boolean;
}

export function RecordPaymentForm({ invoiceId, outstandingPaise, canCancel }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [amount, setAmount] = useState(String(Math.max(outstandingPaise, 0) / 100));
  const [method, setMethod] = useState<"cash" | "upi" | "card" | "bank">("cash");

  function record() {
    setError(null);
    const parsed = recordPaymentSchema.safeParse({
      invoiceId,
      amountPaise: amount ? rupeesToPaise(Number(amount)) : NaN,
      method,
    });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    start(async () => {
      const res = await recordPaymentAction(parsed.data);
      if (!res.ok) return setError(res.error);
      router.refresh();
    });
  }

  function cancel() {
    setError(null);
    start(async () => {
      const res = await cancelInvoiceAction({ invoiceId });
      if (!res.ok) return setError(res.error);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>{en.fees.amountReceived}</Label>
          <Input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="numeric" />
        </div>
        <div className="space-y-1.5">
          <Label>{en.fees.method}</Label>
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value as typeof method)}
            className="flex h-12 w-full rounded-md border border-input bg-background px-3 text-base"
          >
            {METHODS.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
        </div>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button className="w-full" onClick={record} disabled={pending}>
        {pending ? "Saving…" : en.fees.recordPayment}
      </Button>
      {canCancel && (
        <Button variant="ghost" className="w-full text-destructive" onClick={cancel} disabled={pending}>
          {en.fees.cancelInvoice}
        </Button>
      )}
    </div>
  );
}
