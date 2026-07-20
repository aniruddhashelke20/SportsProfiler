/**
 * MSG91 SMS adapter (the real transport behind the Notifier interface).
 *
 * This file has NO `server-only` guard so its pure helpers
 * (`normalizeIndianMobile`, `buildMsg91Sms`) can be unit-tested in Node, and the
 * `Msg91Notifier` takes an injectable `fetch` so a test can assert the request
 * shape without a network call. The server-only `notify` singleton in ./index
 * is the only thing app code imports.
 */

export interface Msg91Config {
  authKey: string;
  senderId: string;
  /** MSG91 route id — "4" is transactional (the default for OTP/receipts). */
  route: string;
}

/** MSG91's v2 bulk-SMS endpoint. Accepts a raw message body (DLT-registered
 *  content is the operator's responsibility at the account level). */
export const MSG91_SMS_URL = "https://api.msg91.com/api/v2/sendsms";

/**
 * Normalise an Indian mobile to MSG91's `country+number` form, e.g.
 * "+91 90000 00001" → "919000000001". Strips spaces/punctuation, a leading
 * trunk 0, and adds the 91 country code when a bare 10-digit number is given.
 * Returns the digits as-is when it can't confidently normalise (already has a
 * country code, or an unexpected length) — MSG91 rejects a bad number, we don't
 * silently drop it.
 */
export function normalizeIndianMobile(raw: string): string {
  let d = (raw || "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1); // 0XXXXXXXXXX
  if (d.length === 10) return `91${d}`;
  return d;
}

/** Build the exact HTTP request MSG91 expects. Pure — no side effects. */
export function buildMsg91Sms(config: Msg91Config, to: string, message: string) {
  return {
    url: MSG91_SMS_URL,
    method: "POST" as const,
    headers: {
      authkey: config.authKey,
      "Content-Type": "application/json",
      accept: "application/json",
    },
    body: {
      sender: config.senderId,
      route: config.route,
      country: "91",
      sms: [{ message, to: [normalizeIndianMobile(to)] }],
    },
  };
}

type FetchLike = (
  input: string,
  init: { method: string; headers: Record<string, string>; body: string },
) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

export class Msg91Notifier {
  constructor(
    private readonly config: Msg91Config,
    private readonly fetchImpl: FetchLike = globalThis.fetch as unknown as FetchLike,
  ) {}

  async sms(to: string, message: string): Promise<void> {
    const req = buildMsg91Sms(this.config, to, message);
    const res = await this.fetchImpl(req.url, {
      method: req.method,
      headers: req.headers,
      body: JSON.stringify(req.body),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`MSG91 SMS failed (${res.status})${detail ? `: ${detail}` : ""}`);
    }
  }

  async whatsapp(to: string, message: string): Promise<void> {
    // MSG91 WhatsApp needs approved templates (not free-form), a separate
    // integration from transactional SMS. Until that's configured, fall back to
    // a logged no-op rather than failing a caller — no code path sends WhatsApp
    // yet. See TECH_DEBT (M5 comms).
    console.warn(`[notify:whatsapp] MSG91 WhatsApp not configured → ${to}: ${message}`);
  }
}
