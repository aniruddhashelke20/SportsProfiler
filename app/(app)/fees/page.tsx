import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getUserContext } from "@/lib/auth/context";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { GenerateInvoicesForm } from "@/components/forms/generate-invoices-form";
import { MarkOverdueForm } from "@/components/forms/mark-overdue-form";
import { InvoiceStatusBadge, type InvoiceStatus } from "@/components/invoice-status-badge";
import { formatPaise, formatDateIST } from "@/lib/format";
import { en } from "@/lib/i18n/en";
import { Settings2 } from "lucide-react";

export const dynamic = "force-dynamic";

interface InvoiceRow {
  id: string;
  period_label: string;
  amount_paise: number;
  due_date: string | null;
  status: InvoiceStatus;
  students: { full_name: string } | null;
}

/** A 'due' invoice past its due date reads as 'overdue' (no cron in M3). */
function effectiveStatus(row: InvoiceRow, today: string): InvoiceStatus {
  if (row.status === "due" && row.due_date && row.due_date < today) return "overdue";
  return row.status;
}

const FILTERS = [
  { key: "all", label: "All" },
  { key: "due", label: en.fees.due },
  { key: "paid", label: en.fees.paid },
] as const;

export default async function FeesPage({
  searchParams,
}: {
  searchParams: { status?: string };
}) {
  const ctx = await getUserContext();
  const isOwner = ctx?.activeRole === "owner";
  const supabase = createClient();
  const today = new Date().toISOString().slice(0, 10);

  const { data } = await supabase
    .from("invoices")
    .select("id, period_label, amount_paise, due_date, status, students(full_name)")
    .order("created_at", { ascending: false })
    .returns<InvoiceRow[]>();
  const invoices = data ?? [];

  // Batches for the per-batch billing selector (owner only; RLS scopes to academy).
  const { data: batchRows } = isOwner
    ? await supabase.from("batches").select("id, name").order("name")
    : { data: null };
  const batches = (batchRows ?? []) as { id: string; name: string }[];

  const outstanding = invoices
    .filter((i) => i.status === "due" || i.status === "overdue")
    .reduce((sum, i) => sum + i.amount_paise, 0);
  const collected = invoices
    .filter((i) => i.status === "paid")
    .reduce((sum, i) => sum + i.amount_paise, 0);

  const filter = searchParams.status ?? "all";
  const shown = invoices.filter((i) => {
    if (filter === "all") return true;
    if (filter === "paid") return i.status === "paid";
    if (filter === "due") return i.status === "due" || i.status === "overdue";
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{en.fees.title}</h1>
        {isOwner && (
          <Link href="/fees/plans">
            <Button size="sm" variant="outline">
              <Settings2 className="h-4 w-4" /> {en.fees.plans}
            </Button>
          </Link>
        )}
      </div>

      {isOwner && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">{en.fees.outstanding}</p>
                <p className="mt-1 text-lg font-semibold">{formatPaise(outstanding)}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">{en.fees.collected}</p>
                <p className="mt-1 text-lg font-semibold">{formatPaise(collected)}</p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{en.fees.generate}</CardTitle>
              <p className="text-sm text-muted-foreground">{en.fees.generateDesc}</p>
            </CardHeader>
            <CardContent className="space-y-4">
              <GenerateInvoicesForm academyId={ctx!.activeAcademyId!} batches={batches} />
              <div className="border-t pt-4">
                <p className="mb-2 text-sm text-muted-foreground">{en.fees.markOverdueDesc}</p>
                <MarkOverdueForm academyId={ctx!.activeAcademyId!} />
              </div>
            </CardContent>
          </Card>
        </>
      )}

      <div className="flex gap-2">
        {FILTERS.map((f) => (
          <Link key={f.key} href={f.key === "all" ? "/fees" : `/fees?status=${f.key}`}>
            <span
              className={`inline-flex rounded-full border px-3 py-1 text-sm ${
                filter === f.key ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground"
              }`}
            >
              {f.label}
            </span>
          </Link>
        ))}
      </div>

      {!shown.length ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            {en.fees.noInvoices}
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-2">
          {shown.map((inv) => (
            <li key={inv.id}>
              <Link href={`/fees/invoices/${inv.id}`}>
                <Card>
                  <CardContent className="flex items-center justify-between p-4">
                    <div>
                      <p className="font-medium">{inv.students?.full_name ?? "Student"}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {inv.period_label}
                        {inv.due_date ? ` · due ${formatDateIST(inv.due_date)}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <p className="font-semibold">{formatPaise(inv.amount_paise)}</p>
                      <InvoiceStatusBadge status={effectiveStatus(inv, today)} />
                    </div>
                  </CardContent>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
