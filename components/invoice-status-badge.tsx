import { cn } from "@/lib/utils";

export type InvoiceStatus = "draft" | "due" | "paid" | "overdue" | "cancelled";

const STYLES: Record<InvoiceStatus, string> = {
  paid: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300",
  due: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  overdue: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  draft: "bg-secondary text-muted-foreground",
  cancelled: "bg-secondary text-muted-foreground line-through",
};

const LABELS: Record<InvoiceStatus, string> = {
  paid: "Paid",
  due: "Due",
  overdue: "Overdue",
  draft: "Draft",
  cancelled: "Cancelled",
};

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2.5 py-1 text-xs font-medium capitalize",
        STYLES[status],
      )}
    >
      {LABELS[status]}
    </span>
  );
}
