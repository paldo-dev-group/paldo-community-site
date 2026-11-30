import { describe, expect, it } from "vitest";
import { buildIcs, escapeIcsText, foldLine, icsDate, type IcsEvent } from "@/lib/events/ics";
import { coverView } from "@/lib/events/cover-view";
import { eventJsonLd, serializeJsonLd } from "@/lib/events/jsonld";

const base: IcsEvent = {
  id: "11111111-2222-4333-8444-555555555555",
  slug: "react-meetup-ab12",
  title: "React Meetup",
  startsAt: new Date("2026-12-05T10:30:00.000Z"),
  endsAt: new Date("2026-12-05T12:00:00.000Z"),
  location: "Makati, Metro Manila",
  note: "Bring a laptop; pizza provided",
  status: "published",
  updatedAt: new Date("2026-11-30T01:02:03.000Z"),
};
const NOW = new Date("2026-11-30T05:00:00.000Z");
const ics = (e: Partial<IcsEvent> = {}) =>
  buildIcs([{ ...base, ...e }], { baseUrl: "https://paldo.example/", calendarName: "Paldo", now: NOW });

describe("ICS", () => {
  it("formats UTC timestamps", () => {
    expect(icsDate(base.startsAt)).toBe("20261205T103000Z");
  });

  it("builds a valid-looking calendar with CRLF endings", () => {
    const out = ics();
    expect(out.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(out.endsWith("END:VEVENT\r\nEND:VCALENDAR\r\n")).toBe(true);
    expect(out.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/); // no bare line breaks anywhere
    expect(out).toContain("UID:11111111-2222-4333-8444-555555555555@paldo.example\r\n");
    expect(out).toContain("DTSTART:20261205T103000Z\r\n");
    expect(out).toContain("DTEND:20261205T120000Z\r\n");
    expect(out).toContain("STATUS:CONFIRMED\r\n");
    expect(out).toContain("URL:https://paldo.example/events/react-meetup-ab12\r\n");
  });

  it("defaults the end to 3 hours after the start", () => {
    expect(ics({ endsAt: null })).toContain("DTEND:20261205T133000Z\r\n");
  });

  it("marks cancelled events", () => {
    const out = ics({ status: "cancelled" });
    expect(out).toContain("STATUS:CANCELLED\r\n");
    expect(out).toContain("SUMMARY:Cancelled: React Meetup\r\n");
  });

  it("escapes special characters and cannot be broken out of by a title", () => {
    expect(escapeIcsText("a,b;c\\d\ne")).toBe("a\\,b\\;c\\\\d\\ne");
    const evil = ics({ title: "x\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nSUMMARY:injected" });
    // Only real line starts count: the escaped text may contain the words, but never starts a line.
    expect(evil.match(/^BEGIN:VEVENT\r$/gm)).toHaveLength(1);
    expect(evil.match(/^END:VEVENT\r$/gm)).toHaveLength(1);
    expect(evil).not.toMatch(/^SUMMARY:injected/m);
    expect(evil).toContain("SUMMARY:x\\nEND:VEVENT\\nBEGIN:VEVENT\\nSUMMARY:injected\r\n");
  });

  it("folds long lines at 75 octets without splitting characters", () => {
    const long = foldLine(`SUMMARY:${"é".repeat(100)}`);
    const parts = long.split("\r\n");
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
    expect(parts.slice(1).every((p) => p.startsWith(" "))).toBe(true);
    expect(long.replace(/\r\n /g, "")).toBe(`SUMMARY:${"é".repeat(100)}`); // unfolds back losslessly
  });

  it("never contains the sharer or attendee data (only the fields it is given)", () => {
    expect(ics()).not.toMatch(/ATTENDEE|ORGANIZER/);
  });
});

describe("JSON-LD", () => {
  const ev = {
    slug: "x", title: "React Meetup", startsAt: base.startsAt, endsAt: base.endsAt,
    format: "in_person" as const, location: "Makati", note: "hello", status: "published",
  };

  it("describes a public event", () => {
    const j = eventJsonLd(ev, "https://paldo.example/events/x");
    expect(j).toMatchObject({
      "@type": "Event", name: "React Meetup", url: "https://paldo.example/events/x",
      startDate: "2026-12-05T10:30:00.000Z", endDate: "2026-12-05T12:00:00.000Z",
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      location: { "@type": "Place", name: "Makati" },
    });
  });

  it("handles online, hybrid, cancelled and missing format", () => {
    expect(eventJsonLd({ ...ev, format: "online", location: null }, "u").location).toEqual({ "@type": "VirtualLocation", url: "u" });
    expect(eventJsonLd({ ...ev, format: "hybrid" }, "u").location).toHaveLength(2);
    expect(eventJsonLd({ ...ev, status: "cancelled" }, "u").eventStatus).toBe("https://schema.org/EventCancelled");
    expect(eventJsonLd({ ...ev, format: null, location: null }, "u")).not.toHaveProperty("eventAttendanceMode");
  });

  it("serializes safely inside a script tag", () => {
    const out = serializeJsonLd({ name: "</script><script>alert(1)</script>" });
    expect(out).not.toContain("<");
    expect(JSON.parse(out).name).toBe("</script><script>alert(1)</script>"); // still round-trips
  });
});

describe("covers in public output", () => {
  const OLD = process.env.NEXT_PUBLIC_SUPABASE_URL;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://proj.supabase.co";
  const withCover = { title: "React Meetup", url: "https://www.lu.ma/abc", coverPath: "e1/a.webp", coverThumbPath: "e1/a-thumb.webp", coverOrigin: "link" as const };

  it("gives public addresses, alt text and a credit for a cover taken from the page", () => {
    expect(coverView(withCover)).toEqual({
      large: "https://proj.supabase.co/storage/v1/object/public/event-covers/e1/a.webp",
      thumb: "https://proj.supabase.co/storage/v1/object/public/event-covers/e1/a-thumb.webp",
      alt: "Cover image for React Meetup",
      credit: { hostname: "lu.ma", href: "https://www.lu.ma/abc" },
    });
  });

  it("has no credit for an uploaded cover, and nothing at all without a cover", () => {
    expect(coverView({ ...withCover, coverOrigin: "upload" })?.credit).toBeNull();
    expect(coverView({ ...withCover, coverPath: null, coverThumbPath: null, coverOrigin: null })).toBeNull();
  });

  it("puts the cover in JSON-LD only when there is one", () => {
    const ev = { slug: "x", title: "T", startsAt: base.startsAt, endsAt: null, format: null, location: null, note: null, status: "published" };
    expect(eventJsonLd(ev, "u").image).toBeUndefined();
    expect(eventJsonLd({ ...ev, image: "https://proj.supabase.co/c.webp" }, "u").image).toEqual(["https://proj.supabase.co/c.webp"]);
    process.env.NEXT_PUBLIC_SUPABASE_URL = OLD;
  });
});
