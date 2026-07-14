import { describe, expect, it } from "vitest";
import { monthsOf, resolveMonth } from "../lib/reports/month-nav";

const rows = (...months: string[]) => months.map((month, i) => ({ id: String(i), month }));

describe("monthsOf", () => {
  it("returns distinct months newest-first", () => {
    expect(monthsOf(rows("2026-05-01", "2026-07-01", "2026-05-01", "2026-06-01"))).toEqual([
      "2026-07-01",
      "2026-06-01",
      "2026-05-01",
    ]);
  });

  it("is empty for no reports", () => {
    expect(monthsOf([])).toEqual([]);
  });
});

describe("resolveMonth", () => {
  const months = ["2026-07-01", "2026-06-01"];

  it("keeps a requested month that exists", () => {
    expect(resolveMonth(months, "2026-06-01")).toBe("2026-06-01");
  });

  it("falls back to the newest month for a missing / absent request", () => {
    expect(resolveMonth(months, "2026-01-01")).toBe("2026-07-01");
    expect(resolveMonth(months, undefined)).toBe("2026-07-01");
  });

  it("is null when there are no months", () => {
    expect(resolveMonth([], "2026-07-01")).toBeNull();
  });
});
