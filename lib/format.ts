import { formatInTimeZone } from "date-fns-tz";

export const IST = "Asia/Kolkata";

/**
 * Format integer paise as INR with Indian digit grouping.
 * All money in CreaseOS is stored as integer paise — never floats.
 * @example formatPaise(12000000) => "₹1,20,000"
 */
export function formatPaise(paise: number, opts?: { showPaise?: boolean }): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: opts?.showPaise ? 2 : 0,
    maximumFractionDigits: opts?.showPaise ? 2 : 0,
  }).format(rupees);
}

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

/** Display a timestamptz in India time. */
export function formatIST(date: Date | string, fmt = "d MMM yyyy, h:mm a"): string {
  return formatInTimeZone(new Date(date), IST, fmt);
}

export function formatDateIST(date: Date | string, fmt = "d MMM yyyy"): string {
  return formatInTimeZone(new Date(date), IST, fmt);
}

const DAY_SHORT: Record<string, string> = {
  mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun",
};

/** "Mon, Wed, Fri · 5:00–6:30 PM" from a batch schedule jsonb. */
export function formatSchedule(schedule: {
  days?: string[];
  start_time?: string;
  end_time?: string;
} | null): string {
  if (!schedule?.days?.length) return "No schedule set";
  const days = schedule.days.map((d) => DAY_SHORT[d] ?? d).join(", ");
  const time =
    schedule.start_time && schedule.end_time
      ? ` · ${to12h(schedule.start_time)}–${to12h(schedule.end_time)}`
      : "";
  return `${days}${time}`;
}

function to12h(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const period = h >= 12 ? "PM" : "AM";
  const hr = h % 12 === 0 ? 12 : h % 12;
  return `${hr}:${String(m).padStart(2, "0")} ${period}`;
}
