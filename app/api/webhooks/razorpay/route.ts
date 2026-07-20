import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { extractPaymentFromWebhook, verifyWebhookSignature } from "@/lib/payments/razorpay";

// node:crypto (signature verify) needs the Node runtime, not edge.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Razorpay webhook. Verifies the signature over the RAW body, then records the
 * payment via the service-role client (RLS bypassed — this is a server-to-server
 * callback with no user session). The `razorpay_payment_id` unique key + an
 * ignore-duplicates upsert make replays idempotent, and the existing
 * `payments_sync_invoice` trigger flips the invoice to `paid`. We always answer
 * 200 on a well-formed event (even a duplicate) so Razorpay stops retrying;
 * only a bad signature / malformed body is a 4xx.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) {
    console.error("[razorpay] webhook hit but RAZORPAY_WEBHOOK_SECRET is unset");
    return NextResponse.json({ error: "not configured" }, { status: 503 });
  }

  const raw = await req.text();
  const signature = req.headers.get("x-razorpay-signature") ?? "";
  if (!verifyWebhookSignature(raw, signature, secret)) {
    return NextResponse.json({ error: "invalid signature" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const extracted = extractPaymentFromWebhook(body);
  // Not an event we act on (or missing fields) — ack so Razorpay stops retrying.
  if (!extracted) return NextResponse.json({ ok: true, ignored: true });

  const supabase = createAdminClient();
  const { error } = await supabase.from("payments").upsert(
    {
      invoice_id: extracted.invoiceId,
      amount_paise: extracted.amountPaise,
      method: extracted.method,
      razorpay_payment_id: extracted.razorpayPaymentId,
      paid_at: new Date().toISOString(),
      raw_webhook: body as Record<string, unknown>,
    },
    { onConflict: "razorpay_payment_id", ignoreDuplicates: true },
  );
  if (error) {
    // A real DB error (not a dup) — 500 so Razorpay retries later.
    console.error("[razorpay] payment insert failed", error.message);
    return NextResponse.json({ error: "record failed" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
