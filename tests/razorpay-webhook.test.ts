import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mock the service-role client (its real module is `server-only`, which throws
// under vitest) and capture the payments upsert so we can assert the row shape.
const { upsertMock, fromMock } = vi.hoisted(() => {
  const upsertMock = vi.fn();
  const fromMock = vi.fn(() => ({ upsert: upsertMock }));
  return { upsertMock, fromMock };
});
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: fromMock }) }));

import { POST } from "@/app/api/webhooks/razorpay/route";

const SECRET = "whsec_test";
const sign = (body: string) => createHmac("sha256", SECRET).update(body).digest("hex");

function makeReq(body: string, signature?: string) {
  return new Request("http://localhost/api/webhooks/razorpay", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(signature ? { "x-razorpay-signature": signature } : {}),
    },
    body,
  }) as unknown as Parameters<typeof POST>[0];
}

const paidBody = JSON.stringify({
  event: "payment_link.paid",
  payload: {
    payment_link: { entity: { reference_id: "inv-1" } },
    payment: { entity: { id: "pay_1", amount: 150000 } },
  },
});

beforeEach(() => {
  process.env.RAZORPAY_WEBHOOK_SECRET = SECRET;
  upsertMock.mockReset().mockResolvedValue({ error: null });
  fromMock.mockClear();
});
afterEach(() => {
  delete process.env.RAZORPAY_WEBHOOK_SECRET;
});

describe("razorpay webhook route", () => {
  it("503s when the webhook secret is unset", async () => {
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
    const res = await POST(makeReq(paidBody, sign(paidBody)));
    expect(res.status).toBe(503);
    expect(upsertMock).not.toHaveBeenCalled();
  });

  it("400s a missing/forged signature without recording anything", async () => {
    expect((await POST(makeReq(paidBody))).status).toBe(400);
    expect((await POST(makeReq(paidBody, "deadbeef"))).status).toBe(400);
    expect(upsertMock).not.toHaveBeenCalled();
  });

  it("400s a valid signature over malformed JSON", async () => {
    const bad = "{not json";
    const res = await POST(makeReq(bad, sign(bad)));
    expect(res.status).toBe(400);
    expect(upsertMock).not.toHaveBeenCalled();
  });

  it("records the payment and 200s on a signed payment_link.paid", async () => {
    const res = await POST(makeReq(paidBody, sign(paidBody)));
    expect(res.status).toBe(200);
    expect(fromMock).toHaveBeenCalledWith("payments");
    const [row, opts] = upsertMock.mock.calls[0];
    expect(row).toMatchObject({
      invoice_id: "inv-1",
      amount_paise: 150000,
      method: "razorpay",
      razorpay_payment_id: "pay_1",
    });
    expect(row.paid_at).toBeTruthy();
    expect(opts).toEqual({ onConflict: "razorpay_payment_id", ignoreDuplicates: true });
  });

  it("200s and ignores an unrelated event without recording", async () => {
    const body = JSON.stringify({ event: "payment.failed", payload: {} });
    const res = await POST(makeReq(body, sign(body)));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ignored: true });
    expect(upsertMock).not.toHaveBeenCalled();
  });

  it("500s so Razorpay retries when the DB write fails", async () => {
    upsertMock.mockResolvedValue({ error: { message: "boom" } });
    const res = await POST(makeReq(paidBody, sign(paidBody)));
    expect(res.status).toBe(500);
  });
});
