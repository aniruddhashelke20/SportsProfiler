import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getUserContext } from "@/lib/auth/context";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { RecordPaymentForm } from "@/components/forms/record-payment-form";
import { PaymentLinkButton } from "@/components/forms/payment-link-button";
import { InvoiceStatusBadge, type InvoiceStatus } from "@/components/invoice-status-badge";
import { formatPaise, formatDateIST, formatIST } from "@/lib/format";
import { en } from "@/lib/i18n/en";
import { ChevronLeft } from "lucide-react";

export const dynamic = "force-dynamic";

interface Invoice {
  id: string;
  period_label: string;
  amount_paise: number;
  due_date: string | null;
  status: InvoiceStatus;
  students: { full_name: string } | null;
  payments: { id: string; amount_paise: number; method: string | null; paid_at: string | null }[];
}

export default async function InvoiceDetailPage({ params }: { params: { id: string } }) {
  const ctx = await getUserContext();
  const isOwner = ctx?.activeRole === "owner";
  const supabase = createClient();

  const { data: inv } = await supabase
    .from("invoices")
    .select(
      "id, period_label, amount_paise, due_date, status, students(full_name), payments(id, amount_paise, method, paid_at)",
    )
    .eq("id", params.id)
    .single<Invoice>();
  if (!inv) notFound();

  const paid = inv.payments.reduce((sum, p) => sum + p.amount_paise, 0);
  const outstanding = Math.max(inv.amount_paise - paid, 0);
  const today = new Date().toISOString().slice(0, 10);
  const status: InvoiceStatus =
    inv.status === "due" && inv.due_date && inv.due_date < today ? "overdue" : inv.status;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Link href="/fees">
          <Button size="icon" variant="ghost"><ChevronLeft className="h-5 w-5" /></Button>
        </Link>
        <h1 className="text-xl font-semibold">{inv.students?.full_name ?? "Invoice"}</h1>
      </div>

      <Card>
        <CardContent className="space-y-3 p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">{inv.period_label}</p>
              {inv.due_date && (
                <p className="text-xs text-muted-foreground">Due {formatDateIST(inv.due_date)}</p>
              )}
            </div>
            <InvoiceStatusBadge status={status} />
          </div>
          <div className="flex items-end justify-between border-t pt-3">
            <span className="text-sm text-muted-foreground">Amount</span>
            <span className="text-2xl font-semibold">{formatPaise(inv.amount_paise)}</span>
          </div>
          {paid > 0 && status !== "paid" && (
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">{en.fees.outstanding}</span>
              <span className="font-medium">{formatPaise(outstanding)}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {inv.payments.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-base">Payments</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {inv.payments.map((p) => (
              <div key={p.id} className="flex items-center justify-between text-sm">
                <span className="capitalize text-muted-foreground">
                  {p.method ?? "payment"}
                  {p.paid_at ? ` · ${formatIST(p.paid_at, "d MMM, h:mm a")}` : ""}
                </span>
                <span className="font-medium">{formatPaise(p.amount_paise)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {isOwner && status !== "paid" && status !== "cancelled" && (
        <Card>
          <CardHeader><CardTitle className="text-base">{en.fees.recordPayment}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <PaymentLinkButton invoiceId={inv.id} />
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              or record manually
              <span className="h-px flex-1 bg-border" />
            </div>
            <RecordPaymentForm
              invoiceId={inv.id}
              outstandingPaise={outstanding}
              canCancel={paid === 0}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
