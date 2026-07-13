import { cn } from "@/lib/utils";

type Status = "present" | "absent" | "late" | "excused";

const DOT: Record<Status, string> = {
  present: "bg-primary",
  absent: "bg-destructive",
  late: "bg-amber-500",
  excused: "bg-muted-foreground",
};

/** Presentational month grid. `marks` maps yyyy-MM-dd → status. `month` is any
 *  date within the month to render (IST). */
export function AttendanceCalendar({
  marks,
  month,
}: {
  marks: Record<string, Status>;
  month: { year: number; month0: number }; // month0 = 0-based
}) {
  const first = new Date(Date.UTC(month.year, month.month0, 1));
  const daysInMonth = new Date(Date.UTC(month.year, month.month0 + 1, 0)).getUTCDate();
  const leading = first.getUTCDay(); // 0=Sun
  const cells: (number | null)[] = [
    ...Array(leading).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const pad = (n: number) => String(n).padStart(2, "0");

  return (
    <div>
      <div className="mb-2 grid grid-cols-7 text-center text-[11px] font-medium text-muted-foreground">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
          <div key={i}>{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((day, i) => {
          if (!day) return <div key={i} />;
          const key = `${month.year}-${pad(month.month0 + 1)}-${pad(day)}`;
          const status = marks[key];
          return (
            <div
              key={i}
              className="flex aspect-square flex-col items-center justify-center rounded-md border text-sm"
            >
              <span className={cn(status ? "font-medium" : "text-muted-foreground")}>{day}</span>
              {status && <span className={cn("mt-0.5 h-1.5 w-1.5 rounded-full", DOT[status])} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}
