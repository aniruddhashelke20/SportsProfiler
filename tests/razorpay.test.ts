import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  buildPaymentLinkRequest,
  createPaymentLink,
  extractPaymentFromWebhook,
  verifyWebhookSignature,
} from "../lib/payments/razorpay";

const SECRET = "whsec_test";
const sign = (body: string) => createHmac("sha256", SECRET).update(body).digest("hex");

describe("verifyWebhookSignature", () => {
  const body = JSON.stringify({ event: "payment_link.paid" });

  it("accepts a correct HMAC-SHA256 signature", () => {
    expect(verifyWebhookSignature(body, sign(body), SECRET)).toBe(true);
  });
  it("rejects a forged signature", () => {
    expect(verifyWebhookSignature(body, "deadbeef", SECRET)).toBe(false);
  });
  it("rejects when the body was tampered with", () => {
    const sig = sign(body);
    expect(verifyWebhookSignature(body + " ", sig, SECRET)).toBe(false);
  });
  it("rejects empty signature or secret", () => {
    expect(verifyWebhookSignature(body, "", SECRET)).toBe(false);
    expect(verifyWebhookSignature(body, sign(body), "")).toBe(false);
  });
});

describe("extractPaymentFromWebhook", () => {
  it("maps payment_link.paid via reference_id", () => {
    const body = {
      event: "payment_link.paid",
      payload: {
        payment_link: { entity: { reference_id: "inv-1" } },
        payment: { entity: { id: "pay_ABC", amount: 150000 } },
      },
    };
    expect(extractPaymentFromWebhook(body)).toEqual({
      invoiceId: "inv-1",
      razorpayPaymentId: "pay_ABC",
      amountPaise: 150000,
      method: "razorpay",
    });
  });

  it("maps payment.captured via notes.invoice_id", () => {
    const body = {
      event: "payment.captured",
      payload: { payment: { entity: { id: "pay_XYZ", amount: 5000, notes: { invoice_id: "inv-2" } } } },
    };
    expect(extractPaymentFromWebhook(body)).toEqual({
      invoiceId: "inv-2",
      razorpayPaymentId: "pay_XYZ",
      amountPaise: 5000,
      method: "razorpay",
    });
  });

  it("returns null for unrelated events", () => {
    expect(extractPaymentFromWebhook({ event: "payment.failed", payload: {} })).toBeNull();
  });

  it("returns null when a required field is missing", () => {
    const body = {
      event: "payment_link.paid",
      payload: { payment_link: { entity: {} }, payment: { entity: { id: "pay_1", amount: 100 } } },
    };
    expect(extractPaymentFromWebhook(body)).toBeNull();
  });
});

describe("buildPaymentLinkRequest", () => {
  it("carries the invoice id in reference_id and notes, with Basic auth", () => {
    const req = buildPaymentLinkRequest(
      { keyId: "rzp_key", keySecret: "rzp_secret" },
      {
        invoiceId: "inv-9",
        amountPaise: 250000,
        description: "Aarav — Jul 2026 fees",
        customer: { name: "Aarav", contact: "919000000001" },
      },
    );
    expect(req.body.amount).toBe(250000);
    expect(req.body.reference_id).toBe("inv-9");
    expect(req.body.notes).toEqual({ invoice_id: "inv-9" });
    expect(req.body.notify).toEqual({ sms: true, email: false });
    const expectedAuth = "Basic " + Buffer.from("rzp_key:rzp_secret").toString("base64");
    expect(req.headers.Authorization).toBe(expectedAuth);
  });

  it("disables SMS notification when the guardian has no phone", () => {
    const req = buildPaymentLinkRequest(
      { keyId: "k", keySecret: "s" },
      { invoiceId: "inv-9", amountPaise: 1000, description: "d", customer: { name: "Aarav" } },
    );
    expect(req.body.notify).toEqual({ sms: false, email: false });
  });
});

describe("createPaymentLink", () => {
  it("returns id + short_url on success", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: "plink_1", short_url: "https://rzp.io/i/abc" }),
      text: async () => "",
    });
    const res = await createPaymentLink(
      { keyId: "k", keySecret: "s" },
      { invoiceId: "inv-1", amountPaise: 1000, description: "d", customer: { name: "n" } },
      fetchMock,
    );
    expect(res).toEqual({ id: "plink_1", shortUrl: "https://rzp.io/i/abc" });
  });

  it("throws with the provider status/detail on failure", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: false, status: 400, json: async () => ({}), text: async () => "bad amount" });
    await expect(
      createPaymentLink(
        { keyId: "k", keySecret: "s" },
        { invoiceId: "inv-1", amountPaise: 1000, description: "d", customer: { name: "n" } },
        fetchMock,
      ),
    ).rejects.toThrow(/Razorpay payment link failed \(400\): bad amount/);
  });
});
