/**
 * Razorpay online-payments adapter.
 *
 * Deliberately split from the server-only call sites: the pure helpers here
 * (`verifyWebhookSignature`, `extractPaymentFromWebhook`) and the injectable-
 * `fetch` `createPaymentLink` are unit-testable in Node without live keys. The
 * money model is unchanged — an online payment is just a service-role INSERT
 * into `payments` (deduped on the unique `razorpay_payment_id`), and the
 * existing `payments_sync_invoice` trigger (0017) flips the invoice to `paid`.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export interface RazorpayConfig {
  keyId: string;
  keySecret: string;
}

const PAYMENT_LINKS_URL = "https://api.razorpay.com/v1/payment_links";

/**
 * Verify a Razorpay webhook's `X-Razorpay-Signature` — HMAC-SHA256(rawBody,
 * webhookSecret) as hex — against the raw (unparsed) request body. Timing-safe;
 * a length or content mismatch returns false rather than throwing, so a forged
 * signature is a clean 400.
 */
export function verifyWebhookSignature(rawBody: string, signature: string, secret: string): boolean {
  if (!signature || !secret) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export interface ExtractedPayment {
  invoiceId: string;
  razorpayPaymentId: string;
  amountPaise: number;
  method: "razorpay";
}

/**
 * Pull the (invoice, payment id, amount) triple out of a verified webhook body.
 * We link back to our invoice via `reference_id` (set on the payment link) for
 * `payment_link.paid`, and via `notes.invoice_id` for a bare `payment.captured`.
 * Returns null for events we don't act on or a payload missing any field.
 */
export function extractPaymentFromWebhook(body: unknown): ExtractedPayment | null {
  const b = body as Record<string, any>;
  const event = b?.event;
  let invoiceId: unknown;
  let payment: Record<string, any> | undefined;

  if (event === "payment_link.paid") {
    invoiceId = b?.payload?.payment_link?.entity?.reference_id;
    payment = b?.payload?.payment?.entity;
  } else if (event === "payment.captured") {
    payment = b?.payload?.payment?.entity;
    invoiceId = payment?.notes?.invoice_id;
  } else {
    return null;
  }

  const razorpayPaymentId = payment?.id;
  const amountPaise = payment?.amount;
  if (
    typeof invoiceId !== "string" ||
    typeof razorpayPaymentId !== "string" ||
    typeof amountPaise !== "number"
  ) {
    return null;
  }
  return { invoiceId, razorpayPaymentId, amountPaise, method: "razorpay" };
}

type FetchLike = (
  input: string,
  init: { method: string; headers: Record<string, string>; body: string },
) => Promise<{ ok: boolean; status: number; json(): Promise<any>; text(): Promise<string> }>;

export interface CreatePaymentLinkParams {
  invoiceId: string;
  amountPaise: number;
  description: string;
  customer: { name: string; contact?: string; email?: string };
  callbackUrl?: string;
}

/** Build the Razorpay Payment Links request. Pure — `reference_id` and
 *  `notes.invoice_id` both carry our invoice id so either webhook can map back. */
export function buildPaymentLinkRequest(config: RazorpayConfig, p: CreatePaymentLinkParams) {
  const auth = Buffer.from(`${config.keyId}:${config.keySecret}`).toString("base64");
  return {
    url: PAYMENT_LINKS_URL,
    method: "POST" as const,
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
    body: {
      amount: p.amountPaise,
      currency: "INR",
      accept_partial: false,
      reference_id: p.invoiceId,
      description: p.description,
      customer: p.customer,
      // Only ask Razorpay to notify on channels we actually have a value for —
      // notify.sms=true with no customer.contact is a 400, which would break
      // link creation for a student whose guardian has no phone on file.
      notify: { sms: Boolean(p.customer.contact), email: Boolean(p.customer.email) },
      notes: { invoice_id: p.invoiceId },
      reminder_enable: true,
      ...(p.callbackUrl ? { callback_url: p.callbackUrl, callback_method: "get" } : {}),
    },
  };
}

/** Create a Razorpay Payment Link. Returns the link id (stored on the invoice)
 *  and the short_url (shown/shared by the owner). Throws on a non-2xx. */
export async function createPaymentLink(
  config: RazorpayConfig,
  params: CreatePaymentLinkParams,
  fetchImpl: FetchLike = globalThis.fetch as unknown as FetchLike,
): Promise<{ id: string; shortUrl: string }> {
  const req = buildPaymentLinkRequest(config, params);
  const res = await fetchImpl(req.url, {
    method: req.method,
    headers: req.headers,
    body: JSON.stringify(req.body),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Razorpay payment link failed (${res.status})${detail ? `: ${detail}` : ""}`);
  }
  const data = await res.json();
  return { id: data.id, shortUrl: data.short_url };
}
