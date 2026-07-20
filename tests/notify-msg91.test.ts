import { describe, expect, it, vi } from "vitest";
import {
  MSG91_SMS_URL,
  Msg91Notifier,
  buildMsg91Sms,
  normalizeIndianMobile,
} from "../lib/notify/msg91";

const config = { authKey: "test-key", senderId: "CRESOS", route: "4" };

describe("normalizeIndianMobile", () => {
  it("adds 91 to a bare 10-digit number", () => {
    expect(normalizeIndianMobile("9000000001")).toBe("919000000001");
  });
  it("strips spaces, punctuation and a +91 prefix", () => {
    expect(normalizeIndianMobile("+91 90000 00001")).toBe("919000000001");
  });
  it("drops a leading trunk 0", () => {
    expect(normalizeIndianMobile("09000000001")).toBe("919000000001");
  });
  it("keeps an already country-coded number", () => {
    expect(normalizeIndianMobile("919000000001")).toBe("919000000001");
  });
});

describe("buildMsg91Sms", () => {
  it("builds the v2 sendsms request with authkey header and normalised recipient", () => {
    const req = buildMsg91Sms(config, "+91 90000 00001", "Hi");
    expect(req.url).toBe(MSG91_SMS_URL);
    expect(req.method).toBe("POST");
    expect(req.headers.authkey).toBe("test-key");
    expect(req.body).toEqual({
      sender: "CRESOS",
      route: "4",
      country: "91",
      sms: [{ message: "Hi", to: ["919000000001"] }],
    });
  });
});

describe("Msg91Notifier.sms", () => {
  it("POSTs the built request to MSG91", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => "" });
    await new Msg91Notifier(config, fetchMock).sms("9000000001", "Payment received");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(MSG91_SMS_URL);
    expect(init.method).toBe("POST");
    expect(init.headers.authkey).toBe("test-key");
    expect(JSON.parse(init.body)).toEqual({
      sender: "CRESOS",
      route: "4",
      country: "91",
      sms: [{ message: "Payment received", to: ["919000000001"] }],
    });
  });

  it("throws with the provider status/detail when the send fails", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: false, status: 401, text: async () => "bad authkey" });
    await expect(new Msg91Notifier(config, fetchMock).sms("9000000001", "x")).rejects.toThrow(
      /MSG91 SMS failed \(401\): bad authkey/,
    );
  });
});
