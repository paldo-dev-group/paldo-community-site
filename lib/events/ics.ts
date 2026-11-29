import { eventEnd } from "./present";

/** The fields a calendar entry needs. Only public data: never attendee names, emails or the sharer's identity. */
export type IcsEvent = {
  id: string;
  slug: string;
  title: string;
  startsAt: Date;
  endsAt: Date | null;
  location: string | null;
  note: string | null;
  status: string; // "published" | "cancelled" (other statuses are never public)
  updatedAt: Date;
};

const CRLF = "\r\n";

/** Text values: backslash, semicolon, comma and newlines are escaped; control characters dropped (RFC 5545 §3.3.11). */
export function escapeIcsText(s: string): string {
  return s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/** UTC timestamp, e.g. 20261205T103000Z. */
export function icsDate(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

/** Lines longer than 75 octets are folded (continuation lines start with one space). Never splits a UTF-8 character. */
export function foldLine(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let curBytes = 0;
  let limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (curBytes + n > limit) {
      out.push(cur);
      cur = "";
      curBytes = 0;
      limit = 74; // the leading space counts
    }
    cur += ch;
    curBytes += n;
  }
  out.push(cur);
  return out.join(CRLF + " ");
}

function vevent(e: IcsEvent, pageUrl: string, host: string, now: Date): string[] {
  const end = e.endsAt ?? eventEnd(e.startsAt, null);
  const lines = [
    "BEGIN:VEVENT",
    `UID:${e.id}@${host}`,
    `DTSTAMP:${icsDate(now)}`,
    `LAST-MODIFIED:${icsDate(e.updatedAt)}`,
    `SEQUENCE:${Math.floor(e.updatedAt.getTime() / 1000)}`,
    `DTSTART:${icsDate(e.startsAt)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${escapeIcsText(e.status === "cancelled" ? `Cancelled: ${e.title}` : e.title)}`,
    `STATUS:${e.status === "cancelled" ? "CANCELLED" : "CONFIRMED"}`,
    `URL:${pageUrl}`,
  ];
  if (e.location) lines.push(`LOCATION:${escapeIcsText(e.location)}`);
  const description = [e.note, `Details: ${pageUrl}`].filter(Boolean).join("\n\n");
  lines.push(`DESCRIPTION:${escapeIcsText(description)}`, "END:VEVENT");
  return lines;
}

/** Builds a complete iCalendar document (CRLF line endings, folded lines). */
export function buildIcs(
  events: IcsEvent[],
  opts: { baseUrl: string; calendarName: string; now?: Date },
): string {
  const base = opts.baseUrl.replace(/\/+$/, "");
  const host = new URL(base).host;
  const now = opts.now ?? new Date();
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Paldo Developers Group//Events//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(opts.calendarName)}`,
    ...events.flatMap((e) => vevent(e, `${base}/events/${e.slug}`, host, now)),
    "END:VCALENDAR",
  ];
  return lines.map(foldLine).join(CRLF) + CRLF;
}
