import { eventEnd } from "./present";

type JsonLdEvent = {
  slug: string;
  title: string;
  startsAt: Date;
  endsAt: Date | null;
  format: "online" | "in_person" | "hybrid" | null;
  location: string | null;
  note: string | null;
  status: string;
  /** Public address of the cover, when there is one. */
  image?: string;
};

const MODE = {
  online: "https://schema.org/OnlineEventAttendanceMode",
  in_person: "https://schema.org/OfflineEventAttendanceMode",
  hybrid: "https://schema.org/MixedEventAttendanceMode",
} as const;

/**
 * schema.org/Event for a PUBLIC event page. Only public facts: no sharer, no attendees, and the
 * link points at the Paldo page (the outbound URL is reached through the page, not published here).
 */
export function eventJsonLd(e: JsonLdEvent, pageUrl: string): Record<string, unknown> {
  const location: Record<string, unknown>[] = [];
  if (e.format === "online" || e.format === "hybrid") {
    location.push({ "@type": "VirtualLocation", url: pageUrl });
  }
  if ((e.format === "in_person" || e.format === "hybrid" || !e.format) && e.location) {
    location.push({ "@type": "Place", name: e.location, address: e.location });
  }
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: e.title,
    url: pageUrl,
    startDate: e.startsAt.toISOString(),
    endDate: eventEnd(e.startsAt, e.endsAt).toISOString(),
    eventStatus: e.status === "cancelled" ? "https://schema.org/EventCancelled" : "https://schema.org/EventScheduled",
    ...(e.format ? { eventAttendanceMode: MODE[e.format] } : {}),
    ...(location.length ? { location: location.length === 1 ? location[0] : location } : {}),
    ...(e.image ? { image: [e.image] } : {}),
    ...(e.note ? { description: e.note.slice(0, 500) } : {}),
  };
}

/** Safe to place inside a <script type="application/ld+json"> tag: "<" can never close the tag or start a comment. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .split(String.fromCharCode(0x2028)).join("\\u2028")
    .split(String.fromCharCode(0x2029)).join("\\u2029");
}
