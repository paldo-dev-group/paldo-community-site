// Pure helpers for the Luma-style event list: a time on each card, and events grouped under a day marker.

/** "4:00 PM" in the event's own timezone (the card shows the timezone name next to it). */
export function formatClock(d: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(d);
}

/** "Wed, Dec 10" in the event's own timezone, for cards shown without a day marker. */
export function formatDayShort(d: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", month: "short", day: "numeric" }).format(d);
}

const ymd = (d: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d); // 2026-11-30

/** The day marker: "Nov 30" over "Monday". The year is added only when it is not the current year. */
export function dayHeader(d: Date, timeZone: string, now: Date): { date: string; weekday: string } {
  const sameYear = ymd(d, timeZone).slice(0, 4) === ymd(now, timeZone).slice(0, 4);
  const date = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) }).format(d);
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long" }).format(d);
  return { date, weekday };
}

export type DayGroup<T> = { key: string; date: string; weekday: string; items: T[] };

/** Groups an already-sorted list by calendar day (in each event's own timezone), keeping the order. */
export function groupByDay<T extends { startsAt: Date; timezone: string }>(items: T[], now: Date = new Date()): DayGroup<T>[] {
  const groups: DayGroup<T>[] = [];
  for (const item of items) {
    const key = ymd(item.startsAt, item.timezone);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(item);
    else groups.push({ key, ...dayHeader(item.startsAt, item.timezone, now), items: [item] });
  }
  return groups;
}
