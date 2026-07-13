import "server-only";

/**
 * Notification adapter interface. In M1 the only implementation is a console
 * logger (local dev has no SMS gateway). M3 adds MSG91 / WhatsApp adapters
 * behind this same interface and logs to notification_log. Do not call provider
 * SDKs directly elsewhere — always go through `notify`.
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
    // case "msg91": return new Msg91Notifier();  // M3
    default:
      return new ConsoleNotifier();
  }
}

export const notify: Notifier = resolveNotifier();
