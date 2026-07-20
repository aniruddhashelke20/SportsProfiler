import "server-only";
import { Msg91Notifier } from "./msg91";

/**
 * Notification adapter interface. Local dev has no SMS gateway, so the default
 * is a console logger; setting `SMS_PROVIDER=msg91` (+ the MSG91_* env) swaps in
 * the real transport. Do not call provider SDKs directly elsewhere — always go
 * through `notify`, so sends stay swappable and logged.
 */
export interface Notifier {
  sms(to: string, message: string): Promise<void>;
  whatsapp(to: string, message: string): Promise<void>;
}

class ConsoleNotifier implements Notifier {
  async sms(to: string, message: string) {
    console.info(`[notify:sms] → ${to}: ${message}`);
  }
  async whatsapp(to: string, message: string) {
    console.info(`[notify:whatsapp] → ${to}: ${message}`);
  }
}

function resolveNotifier(): Notifier {
  switch (process.env.SMS_PROVIDER) {
    case "msg91": {
      const authKey = process.env.MSG91_AUTH_KEY;
      const senderId = process.env.MSG91_SENDER_ID;
      if (!authKey || !senderId) {
        // Misconfigured prod is safer loud-but-degraded than crashing every
        // send — log and fall back to console so the app keeps working.
        console.error("[notify] SMS_PROVIDER=msg91 but MSG91_AUTH_KEY / MSG91_SENDER_ID missing; using console.");
        return new ConsoleNotifier();
      }
      return new Msg91Notifier({ authKey, senderId, route: process.env.MSG91_ROUTE || "4" });
    }
    default:
      return new ConsoleNotifier();
  }
}

export const notify: Notifier = resolveNotifier();
