import { describe, expect, it } from "vitest";
import { SIMILAR_TITLE_THRESHOLD, titleSimilarity } from "@/lib/events/duplicates";
import { buildSlug, newShortId, slugify } from "@/lib/events/slug";
import { zonedLocalToUtc } from "@/lib/events/time";
import {
  InvalidTransitionError, assertTransition, canTransition, changedMaterialFields,
} from "@/lib/events/transitions";
import { parseEventUrl } from "@/lib/events/url";
import { cleanText, parseEventInput } from "@/lib/validation/event";

describe("parseEventUrl", () => {
  it("strips tracking params and fragments but keeps meaningful ones", () => {
    const r = parseEventUrl("https://lu.ma/e/abc?utm_source=fb&fbclid=1&ref=friend&tab=2#section");
    expect(r.ok && r.url).toBe("https://lu.ma/e/abc?ref=friend&tab=2");
  });

  it("makes equivalent links share one canonical form", () => {
    const a = parseEventUrl("https://www.Meetup.com/Paldo/events/123/?b=2&a=1&utm_campaign=x");
    const b = parseEventUrl("https://meetup.com/paldo/events/123?a=1&b=2");
    expect(a.ok && b.ok && a.canonicalUrl === b.canonicalUrl).toBe(true);
  });

  it("keeps different events distinct", () => {
    const a = parseEventUrl("https://meetup.com/paldo/events/123");
    const b = parseEventUrl("https://meetup.com/paldo/events/124");
    expect(a.ok && b.ok && a.canonicalUrl !== b.canonicalUrl).toBe(true);
  });

  it.each([
    "", "   ", "http://example.com/e", "javascript:alert(1)", "data:text/html,hi",
    "ftp://example.com", "https://user:pw@example.com/e", "https://localhost/e",
    "https://127.0.0.1/e", "https://[::1]/e", "https://intranet/e", "not a url",
    "https://example.com/a b", `https://example.com/${"a".repeat(2000)}`,
  ])("rejects %j", (value) => {
    expect(parseEventUrl(value).ok).toBe(false);
  });
});

describe("zonedLocalToUtc", () => {
  it("converts Manila time (UTC+8, no DST)", () => {
    expect(zonedLocalToUtc("2026-12-05T18:30", "Asia/Manila")?.toISOString()).toBe("2026-12-05T10:30:00.000Z");
  });

  it("handles daylight saving in other zones", () => {
    expect(zonedLocalToUtc("2026-07-01T12:00", "America/New_York")?.toISOString()).toBe("2026-07-01T16:00:00.000Z");
    expect(zonedLocalToUtc("2026-12-01T12:00", "America/New_York")?.toISOString()).toBe("2026-12-01T17:00:00.000Z");
  });

  it.each(["2026-02-31T10:00", "2026-13-01T10:00", "2026-12-05 18:30", "2026-12-05T25:00", "tomorrow"])(
    "rejects %j", (v) => expect(zonedLocalToUtc(v, "Asia/Manila")).toBeNull(),
  );

  it("rejects unknown timezones", () => {
    expect(zonedLocalToUtc("2026-12-05T18:30", "Mars/Olympus")).toBeNull();
  });
});

describe("event transitions", () => {
  it("allows the planned paths", () => {
    expect(canTransition("pending_review", "published")).toBe(true);
    expect(canTransition("pending_review", "changes_requested")).toBe(true);
    expect(canTransition("changes_requested", "pending_review")).toBe(true);
    expect(canTransition("published", "unpublished")).toBe(true);
    expect(canTransition("unpublished", "published")).toBe(true);
    expect(canTransition("published", "cancelled")).toBe(true);
  });

  it("blocks everything else, including leaving terminal states", () => {
    for (const from of ["rejected", "withdrawn", "expired", "cancelled"] as const) {
      for (const to of ["published", "pending_review", "unpublished"] as const) {
        expect(canTransition(from, to)).toBe(false);
      }
    }
    expect(canTransition("pending_review", "unpublished")).toBe(false);
    expect(canTransition("published", "pending_review")).toBe(false);
    expect(() => assertTransition("rejected", "published")).toThrow(InvalidTransitionError);
  });
});

describe("organizer input", () => {
  it("is trimmed and cleaned of control characters", () => {
    const r = parseEventInput({ url: "https://example.com/e", title: "T", startsAt: "2099-01-01T10:00", organizer: "  Notion \u202EPH\u200B  " }, { now: new Date("2026-01-01T00:00:00Z") });
    expect(r.ok && r.data.organizer).toBe("Notion PH");
  });
});

describe("changedMaterialFields", () => {
  const base = {
    url: "https://a.com/e", title: "T", startsAt: new Date("2026-12-05T10:00:00Z"),
    endsAt: null, timezone: "Asia/Manila", format: null, location: null,
  };

  it("detects nothing when equal (dates compared by instant)", () => {
    expect(changedMaterialFields(base, { ...base, startsAt: new Date("2026-12-05T10:00:00Z") })).toEqual([]);
  });

  it("treats a changed organizer as a material change", () => {
    expect(changedMaterialFields({ ...base, organizer: "A" }, { ...base, organizer: "B" })).toEqual(["organizer"]);
    expect(changedMaterialFields({ ...base, organizer: null }, { ...base, organizer: undefined })).toEqual([]);
  });

  it("detects link, title, time, and location changes", () => {
    const out = changedMaterialFields(base, {
      ...base, url: "https://b.com/e", title: "U", startsAt: new Date("2026-12-06T10:00:00Z"), location: "Cebu",
    });
    expect(out).toEqual(["url", "title", "startsAt", "location"]);
  });

  it("treats undefined and null as the same", () => {
    expect(changedMaterialFields({ ...base, format: null }, { ...base, format: undefined })).toEqual([]);
  });
});

describe("slugs", () => {
  it("slugifies titles safely", () => {
    expect(slugify("  Paldo DevCon 2026: Réunion & Más!  ")).toBe("paldo-devcon-2026-reunion-mas");
    expect(slugify("🔥🔥🔥")).toBe("event");
    expect(slugify("x".repeat(200)).length).toBeLessThanOrEqual(60);
  });

  it("appends the short id", () => {
    const id = newShortId();
    expect(id).toMatch(/^[a-z2-9]{8}$/);
    expect(buildSlug("Hello World", id)).toBe(`hello-world-${id}`);
  });

  it("generates distinct ids", () => {
    expect(new Set(Array.from({ length: 200 }, () => newShortId())).size).toBe(200);
  });
});

describe("titleSimilarity", () => {
  it("flags near-identical titles", () => {
    expect(titleSimilarity("Paldo Dev Meetup Manila", "Paldo Dev Meetup — Manila")).toBeGreaterThanOrEqual(SIMILAR_TITLE_THRESHOLD);
  });

  it("does not flag different events", () => {
    expect(titleSimilarity("React Workshop", "Intro to Rust Bootcamp")).toBeLessThan(SIMILAR_TITLE_THRESHOLD);
    expect(titleSimilarity("", "Anything")).toBe(0);
  });
});

describe("parseEventInput", () => {
  const now = new Date("2026-11-29T00:00:00Z");
  const valid = { url: "https://lu.ma/e/abc?utm_source=x", title: "  Paldo  Meetup ", startsAt: "2026-12-05T18:30" };

  it("accepts a minimal valid share and fills defaults", () => {
    const r = parseEventInput(valid, { now });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.title).toBe("Paldo Meetup");
      expect(r.data.url).toBe("https://lu.ma/e/abc");
      expect(r.data.timezone).toBe("Asia/Manila");
      expect(r.data.startsAt.toISOString()).toBe("2026-12-05T10:30:00.000Z");
      expect(r.data.showAttribution).toBe(true);
      expect(r.data.endsAt).toBeNull();
      expect(r.data.format).toBeNull();
    }
  });

  it("treats blank optional fields as absent", () => {
    const r = parseEventInput({ ...valid, endsAt: "", format: "", location: " ", note: "", organizer: " " }, { now });
    expect(r.ok && r.data.location === null && r.data.note === null && r.data.format === null && r.data.organizer === null).toBe(true);
  });

  it("rejects past starts for new shares but allows them for edits", () => {
    const past = { ...valid, startsAt: "2026-11-01T10:00" };
    expect(parseEventInput(past, { now }).ok).toBe(false);
    expect(parseEventInput(past, { now, requireFutureStart: false }).ok).toBe(true);
  });

  it("rejects an end before the start", () => {
    const r = parseEventInput({ ...valid, endsAt: "2026-12-05T17:00" }, { now });
    expect(!r.ok && r.errors.endsAt).toBeTruthy();
  });

  it("reports each problem on its own field", () => {
    const r = parseEventInput({ url: "http://x.com", title: "", startsAt: "nope" }, { now });
    expect(!r.ok && r.errors.url && r.errors.title && r.errors.startsAt).toBeTruthy();
  });

  it("enforces length limits", () => {
    expect(parseEventInput({ ...valid, title: "x".repeat(121) }, { now }).ok).toBe(false);
    expect(parseEventInput({ ...valid, note: "x".repeat(281) }, { now }).ok).toBe(false);
    expect(parseEventInput({ ...valid, location: "x".repeat(121) }, { now }).ok).toBe(false);
    expect(parseEventInput({ ...valid, organizer: "x".repeat(81) }, { now }).ok).toBe(false);
  });

  it("strips control and zero-width characters", () => {
    const r = parseEventInput({ ...valid, title: "Pal​do\u0007 Meetup", note: "line1\r\n\r\n\r\n\r\nline2" }, { now });
    expect(r.ok && r.data.title).toBe("Paldo Meetup");
    expect(r.ok && r.data.note).toBe("line1\n\nline2");
  });

  it("rejects an unknown format value", () => {
    expect(parseEventInput({ ...valid, format: "teleport" }, { now }).ok).toBe(false);
  });
});

import { utcToZonedLocal } from "@/lib/events/time";
import { comingLabel, eventEnd, formatEventWhen, hostnameOf, isPast } from "@/lib/events/present";

describe("utcToZonedLocal", () => {
  it("round-trips with zonedLocalToUtc", () => {
    const utc = zonedLocalToUtc("2026-12-05T18:30", "Asia/Manila")!;
    expect(utcToZonedLocal(utc, "Asia/Manila")).toBe("2026-12-05T18:30");
    const ny = zonedLocalToUtc("2026-07-01T12:00", "America/New_York")!;
    expect(utcToZonedLocal(ny, "America/New_York")).toBe("2026-07-01T12:00");
  });
  it("renders midnight as 00:xx, not 24:xx", () => {
    expect(utcToZonedLocal(new Date("2026-12-05T16:05:00Z"), "Asia/Manila")).toBe("2026-12-06T00:05");
  });
});

describe("present helpers", () => {
  const start = new Date("2026-12-05T10:30:00Z");

  it("always shows the timezone", () => {
    expect(formatEventWhen(start, null, "Asia/Manila")).toBe("Sat, Dec 5, 2026 · 6:30 PM Asia/Manila");
    expect(formatEventWhen(start, new Date("2026-12-05T12:00:00Z"), "Asia/Manila")).toBe("Sat, Dec 5, 2026 · 6:30 PM – 8:00 PM Asia/Manila");
    expect(formatEventWhen(start, new Date("2026-12-06T12:00:00Z"), "Asia/Manila")).toContain("Sun, Dec 6, 2026");
  });

  it("derives past/upcoming from timestamps, assuming 3 hours when there is no end", () => {
    expect(eventEnd(start, null).toISOString()).toBe("2026-12-05T13:30:00.000Z");
    expect(isPast(start, null, new Date("2026-12-05T12:00:00Z"))).toBe(false);
    expect(isPast(start, null, new Date("2026-12-05T14:00:00Z"))).toBe(true);
    expect(isPast(start, new Date("2026-12-05T11:00:00Z"), new Date("2026-12-05T12:00:00Z"))).toBe(true);
  });

  it("extracts a display hostname", () => {
    expect(hostnameOf("https://www.lu.ma/e/abc")).toBe("lu.ma");
    expect(hostnameOf("garbage")).toBe("");
  });
});

describe("cleanText hidden characters", () => {
  it.each([
    ["zero-width space", "\u200B"], ["left-to-right mark", "\u200E"], ["right-to-left mark", "\u200F"],
    ["bidi embedding and override", "\u202A\u202B\u202C\u202D\u202E"],
    ["bidi isolates", "\u2066\u2067\u2068\u2069"], ["arabic letter mark", "\u061C"],
    ["soft hyphen", "\u00AD"], ["mongolian vowel separator", "\u180E"],
    ["word joiner", "\u2060"], ["byte order mark", "\uFEFF"], ["control characters", "\u0000\u0007\u001F\u007F"],
  ])("removes %s", (_name, chars) => {
    expect(cleanText(`Paldo${chars} Meetup`)).toBe("Paldo Meetup");
  });

  it("keeps normal text, including Arabic and Hebrew letters and emoji", () => {
    expect(cleanText("مرحبا שלום Paldo 🎉")).toBe("مرحبا שלום Paldo 🎉");
  });
});

describe("comingLabel", () => {
  it("uses singular and plural forms", () => {
    expect(comingLabel(0)).toBe("0 members of this community are coming");
    expect(comingLabel(1)).toBe("1 member of this community is coming");
    expect(comingLabel(27)).toBe("27 members of this community are coming");
  });
});
