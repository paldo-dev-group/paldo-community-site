import { describe, expect, it } from "vitest";
import { dayHeader, formatClock, groupByDay } from "@/lib/events/timeline";

const MNL = "Asia/Manila"; // UTC+8
const at = (iso: string) => new Date(iso);

describe("event timeline", () => {
  it("formats the start time in the event's own timezone", () => {
    expect(formatClock(at("2026-11-30T08:00:00Z"), MNL)).toBe("4:00 PM");
    expect(formatClock(at("2026-11-30T08:00:00Z"), "America/New_York")).toBe("3:00 AM");
  });

  it("builds the day header: short date and full weekday, year only when it is not the current year", () => {
    const now = at("2026-12-05T00:00:00Z");
    expect(dayHeader(at("2026-11-30T08:00:00Z"), MNL, now)).toEqual({ date: "Nov 30", weekday: "Monday" });
    expect(dayHeader(at("2025-11-26T08:00:00Z"), MNL, now)).toEqual({ date: "Nov 26, 2025", weekday: "Wednesday" });
  });

  it("uses the event's timezone for the day, not UTC (11 PM Manila on Nov 30 is still Nov 30)", () => {
    const e = at("2026-11-30T15:30:00Z"); // 23:30 in Manila, 15:30 UTC
    expect(dayHeader(e, MNL, at("2026-12-05T00:00:00Z")).date).toBe("Nov 30");
    const lateUtc = at("2026-11-30T17:00:00Z"); // 01:00 Dec 1 in Manila
    expect(dayHeader(lateUtc, MNL, at("2026-12-05T00:00:00Z")).date).toBe("Dec 1");
  });

  it("groups consecutive events by day and keeps their order", () => {
    const items = [
      { id: "a", startsAt: at("2026-11-30T01:00:00Z"), timezone: MNL }, // 9 AM Nov 30
      { id: "b", startsAt: at("2026-11-30T08:00:00Z"), timezone: MNL }, // 4 PM Nov 30
      { id: "c", startsAt: at("2026-12-02T08:00:00Z"), timezone: MNL },
    ];
    const g = groupByDay(items, at("2026-12-05T00:00:00Z"));
    expect(g.map((x) => [x.date, x.weekday, x.items.map((i) => i.id)])).toEqual([
      ["Nov 30", "Monday", ["a", "b"]],
      ["Dec 2", "Wednesday", ["c"]],
    ]);
  });

  it("returns no groups for no events", () => {
    expect(groupByDay([], new Date())).toEqual([]);
  });
});
