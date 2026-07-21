"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { notify } from "@/lib/notify";
import { formatPaise } from "@/lib/format";
import {
  feePlanSchema,
  assignFeeSchema,
  generateInvoicesSchema,
  recordPaymentSchema,
  cancelInvoiceSchema,
  markOverdueSchema,
  createPaymentLinkSchema,
} from "@/lib/validators";
import { createPaymentLink } from "@/lib/payments/razorpay";

export type Result = { ok: true } | { ok: false; error: string };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-07" → { month: "2026-07-01", label: "Jul 2026" }. */
function periodParts(periodMonth: string) {
  const [y, m] = periodMonth.split("-").map(Number);
  return { month: `${periodMonth}-01`, label: `${MONTHS[m - 1]} ${y}` };
}

export async function saveFeePlanAction(raw: unknown): Promise<Result> {
  const parsed = feePlanSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const i = parsed.data;

  const supabase = createClient();
  const row = {
    academy_id: i.academyId,
    name: i.name,
    amount_paise: i.amountPaise,
    period: i.period,
    admission_fee_paise: i.admissionFeePaise,
  };
  const { error } = i.id
    ? await supabase.from("fee_plans").update(row).eq("id", i.id)
    : await supabase.from("fee_plans").insert(row);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/fees/plans");
  return { ok: true };
}

export async function assignFeePlanAction(raw: unknown): Promise<Result> {
  const parsed = assignFeeSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const i = parsed.data;

  const supabase = createClient();
  const { error } = await supabase.from("student_fee_assignments").insert({
    student_id: i.studentId,
    fee_plan_id: i.feePlanId,
    discount_paise: i.discountPaise,
    start_month: `${i.startMonth}-01`,
  });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/fees/plans");
  revalidatePath(`/students/${i.studentId}`);
  return { ok: true };
}

/** Bill every active, fee-assigned student for a period. Idempotent — a second
 *  run for the same period adds only students who weren't billed yet. */
export async function generateInvoicesAction(
  raw: unknown,
): Promise<{ ok: true; created: number } | { ok: false; error: string }> {
  const parsed = generateInvoicesSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const i = parsed.data;
  const { month, label } = periodParts(i.periodMonth);
  const dueDate = i.dueDate || null;

  const supabase = createClient();
  const { data, error } = await supabase.rpc("generate_invoices", {
    _academy: i.academyId,
    _period_label: label,
    _period_month: month,
    _due_date: dueDate,
    _batch_id: i.batchId || null,
    _prorate: i.prorate ?? false,
  });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/fees");
  return { ok: true, created: (data as number) ?? 0 };
}

export async function recordPaymentAction(raw: unknown): Promise<Result> {
  const parsed = recordPaymentSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const i = parsed.data;

  const supabase = createClient();
  const { error } = await supabase.from("payments").insert({
    invoice_id: i.invoiceId,
    amount_paise: i.amountPaise,
    method: i.method,
    paid_at: new Date().toISOString(),
  });
  // The payments_sync_invoice trigger flips the invoice to 'paid' when covered.
  if (error) return { ok: false, error: error.message };

  await notifyPaymentReceived(i.invoiceId, i.amountPaise).catch(() => {});

  revalidatePath("/fees");
  revalidatePath(`/fees/invoices/${i.invoiceId}`);
  return { ok: true };
}

/** Flip every past-due 'due' invoice to 'overdue' for the academy. Idempotent —
 *  a second run sweeps nothing new. Owner-gated by the RPC. */
export async function markOverdueInvoicesAction(
  raw: unknown,
): Promise<{ ok: true; updated: number } | { ok: false; error: string }> {
  const parsed = markOverdueSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const supabase = createClient();
  const { data, error } = await supabase.rpc("mark_overdue_invoices", {
    _academy: parsed.data.academyId,
  });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/fees");
  return { ok: true, updated: (data as number) ?? 0 };
}

export async function cancelInvoiceAction(raw: unknown): Promise<Result> {
  const parsed = cancelInvoiceSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const supabase = createClient();
  const { error } = await supabase
    .from("invoices")
    .update({ status: "cancelled" })
    .eq("id", parsed.data.invoiceId)
    .neq("status", "paid");
  if (error) return { ok: false, error: error.message };

  revalidatePath("/fees");
  revalidatePath(`/fees/invoices/${parsed.data.invoiceId}`);
  return { ok: true };
}

/** Create a Razorpay payment link for an invoice and stamp its id on the
 *  invoice. Owner-only in practice (the invoice read + update are RLS-gated).
 *  Returns the short_url the owner shares with the guardian. The actual payment
 *  lands via the webhook (app/api/webhooks/razorpay), reusing the same
 *  payments → sync_invoice_paid path as cash. */
export async function createPaymentLinkAction(
  raw: unknown,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const parsed = createPaymentLinkSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    return { ok: false, error: "Online payments aren't configured. Add Razorpay keys to enable this." };
  }

  const supabase = createClient();
  const { data: inv, error } = await supabase
    .from("invoices")
    .select(
      "id, period_label, amount_paise, status, students(full_name, guardian_students(guardians(phone))), payments(amount_paise)",
    )
    .eq("id", parsed.data.invoiceId)
    .single<{
      id: string;
      period_label: string;
      amount_paise: number;
      status: string;
      students: {
        full_name: string;
        guardian_students: { guardians: { phone: string | null } | null }[];
      } | null;
      payments: { amount_paise: number }[];
    }>();
  if (error || !inv) return { ok: false, error: error?.message ?? "Invoice not found." };
  if (inv.status === "paid" || inv.status === "cancelled") {
    return { ok: false, error: "This invoice is already settled." };
  }

  const paid = inv.payments.reduce((s, p) => s + p.amount_paise, 0);
  const outstanding = Math.max(inv.amount_paise - paid, 0);
  if (outstanding <= 0) return { ok: false, error: "Nothing outstanding on this invoice." };

  const name = inv.students?.full_name ?? "Student";
  const phone = inv.students?.guardian_students?.[0]?.guardians?.phone ?? undefined;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;

  let link: { id: string; shortUrl: string };
  try {
    link = await createPaymentLink(
      { keyId, keySecret },
      {
        invoiceId: inv.id,
        amountPaise: outstanding,
        description: `${name} — ${inv.period_label} fees`,
        customer: { name, contact: phone },
        callbackUrl: appUrl ? `${appUrl}/fees/invoices/${inv.id}` : undefined,
      },
    );
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not create payment link." };
  }

  const { error: updErr } = await supabase
    .from("invoices")
    .update({ razorpay_payment_link_id: link.id })
    .eq("id", inv.id);
  if (updErr) return { ok: false, error: updErr.message };

  revalidatePath(`/fees/invoices/${inv.id}`);
  return { ok: true, url: link.shortUrl };
}

/** Best-effort SMS receipt to the student's guardians, logged to
 *  notification_log. Never blocks the payment write. */
async function notifyPaymentReceived(invoiceId: string, amountPaise: number) {
  const supabase = createClient();
  const { data } = await supabase
    .from("invoices")
    .select("academy_id, period_label, students(full_name, guardian_students(guardians(user_id, phone)))")
    .eq("id", invoiceId)
    .single<{
      academy_id: string;
      period_label: string;
      students: {
        full_name: string;
        guardian_students: { guardians: { user_id: string | null; phone: string | null } | null }[];
      } | null;
    }>();
  if (!data?.students) return;

  const name = data.students.full_name;
  const msg = `Payment of ${formatPaise(amountPaise)} received for ${name} (${data.period_label}). Thank you.`;
  for (const gs of data.students.guardian_students ?? []) {
    const phone = gs.guardians?.phone;
    if (!phone) continue;
    await notify.sms(phone, msg);
    // Log the send for the owner's audit trail (owner INSERT policy on the log).
    await supabase.from("notification_log").insert({
      academy_id: data.academy_id,
      user_id: gs.guardians?.user_id ?? null,
      channel: "sms",
      payload: { message: msg, phone, invoice_id: invoiceId },
      status: "sent",
    });
  }
}
