// Display helpers shared by pages, OG images, and emails. Pure functions only.
import type { EventStatus } from "./transitions";

export const FORMAT_LABEL = { online: "Online", in_person: "In person", hybrid: "Hybrid" } as const;

export const STATUS_LABEL: Record<EventStatus, string> = {
  pending_review: "Pending review",
  changes_requested: "Changes requested",
  withdrawn: "Withdrawn",
  rejected: "Rejected",
  expired: "Expired",
  published: "Published",
  unpublished: "Unpublished",
  cancelled: "Cancelled",
};

export type BadgeTone = "default" | "secondary" | "destructive" | "outline";
export const STATUS_TONE: Record<EventStatus, BadgeTone> = {
  pending_review: "secondary",
  changes_requested: "outline",
  withdrawn: "outline",
  rejected: "destructive",
  expired: "outline",
  published: "default",
  unpublished: "outline",
  cancelled: "destructive",
};

const dateFmt = (tz: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", year: "numeric" });
const timeFmt = (tz: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" });

/** "Sat, Dec 5, 2026 · 6:30 PM – 8:00 PM Asia/Manila". The timezone is always shown. */
export function formatEventWhen(startsAt: Date, endsAt: Date | null, timeZone: string): string {
  const d = dateFmt(timeZone), t = timeFmt(timeZone);
  const startDay = d.format(startsAt);
  if (!endsAt) return `${startDay} · ${t.format(startsAt)} ${timeZone}`;
  const endDay = d.format(endsAt);
  return startDay === endDay
    ? `${startDay} · ${t.format(startsAt)} – ${t.format(endsAt)} ${timeZone}`
    : `${startDay} ${t.format(startsAt)} – ${endDay} ${t.format(endsAt)} ${timeZone}`;
}

export function shortDate(startsAt: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric" }).format(startsAt);
}

export function hostnameOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

/** Events without an end time are treated as running 3 hours (used for upcoming/past). */
export const DEFAULT_DURATION_HOURS = 3;
export function eventEnd(startsAt: Date, endsAt: Date | null): Date {
  return endsAt ?? new Date(startsAt.getTime() + DEFAULT_DURATION_HOURS * 3_600_000);
}
export function isPast(startsAt: Date, endsAt: Date | null, now = new Date()): boolean {
  return eventEnd(startsAt, endsAt).getTime() <= now.getTime();
}

/** Attendance headline from the design: "27 members of this community are coming". */
export function comingLabel(n: number): string {
  return n === 1 ? "1 member of this community is coming" : `${n} members of this community are coming`;
}
