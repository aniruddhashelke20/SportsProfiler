import { describe, expect, it } from "vitest";
import { attendanceMonths, monthSummary, type DatedStatus } from "../lib/attendance/summary";

const recs: DatedStatus[] = [
  { date: "2026-07-02", status: "present" },
  { date: "2026-07-04", status: "late" },
  { date: "2026-07-09", status: "absent" },
  { date: "2026-06-03", status: "present" },
  { date: null, status: "excused" }, // orphan (no session_date) — ignored
];

describe("attendanceMonths", () => {
  it("lists data months plus the current month, newest-first, de-duped", () => {
    expect(attendanceMonths(recs, "2026-08")).toEqual(["2026-08", "2026-07", "2026-06"]);
  });

  it("always includes the current month even with no records", () => {
    expect(attendanceMonths([], "2026-08")).toEqual(["2026-08"]);
  });

  it("does not duplicate the current month when it also has data", () => {
    expect(attendanceMonths(recs, "2026-07")).toEqual(["2026-07", "2026-06"]);
  });
});

describe("monthSummary", () => {
  it("scopes marks and % to the selected month (attended = present or late)", () => {
    const jul = monthSummary(recs, "2026-07");
    expect(jul.total).toBe(3);
    expect(jul.present).toBe(2); // present + late
    expect(jul.pct).toBe(67); // 2/3
    expect(jul.marks).toEqual({
      "2026-07-02": "present",
      "2026-07-04": "late",
      "2026-07-09": "absent",
    });
  });

  it("counts a different month independently", () => {
    const jun = monthSummary(recs, "2026-06");
    expect(jun.total).toBe(1);
    expect(jun.pct).toBe(100);
  });

  it("is 0% with no sessions in the month", () => {
    const aug = monthSummary(recs, "2026-08");
    expect(aug.total).toBe(0);
    expect(aug.pct).toBe(0);
    expect(aug.marks).toEqual({});
  });
});
