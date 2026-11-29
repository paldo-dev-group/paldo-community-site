import { describe, expect, it } from "vitest";
import { idempotencyKey } from "@/lib/announcements/keys";
import { buildMessage, eventPageUrl, whatsappShareUrl } from "@/lib/announcements/template";

const event = {
  slug: "paldo-meetup-abc23456", title: "Paldo Meetup", startsAt: new Date("2026-12-05T10:30:00Z"),
  timezone: "Asia/Manila", format: "hybrid" as const, location: "Makati", note: "Bring a laptop",
};

describe("idempotencyKey", () => {
  it("new-event keys ignore the revision so edits can't re-announce", () => {
    expect(idempotencyKey("new_event", "e1", "d1")).toBe("NEW_EVENT:e1:d1");
    expect(idempotencyKey("new_event", "e1", "d1", 5)).toBe("NEW_EVENT:e1:d1");
  });
  it("update keys include the revision; cancelled keys do not", () => {
    expect(idempotencyKey("update", "e1", "d1", 2)).toBe("UPDATE:e1:d1:2");
    expect(idempotencyKey("update", "e1", "d1", 3)).not.toBe(idempotencyKey("update", "e1", "d1", 2));
    expect(idempotencyKey("cancelled", "e1", "d1")).toBe("CANCELLED:e1:d1");
  });
  it("requires a revision for updates", () => {
    expect(() => idempotencyKey("update", "e1", "d1")).toThrow();
  });
});

describe("buildMessage", () => {
  const url = "https://paldo.example";

  it("renders the new-event message with time in the event timezone", () => {
    const m = buildMessage("new_event", event, url);
    expect(m).toContain("🚀 NEW EVENT ON PALDO");
    expect(m).toContain("Paldo Meetup");
    expect(m).toContain("Sat, Dec 5, 2026 · 6:30 PM Asia/Manila");
    expect(m).toContain("📍 Hybrid · Makati");
    expect(m).toContain("Bring a laptop");
    expect(m.endsWith("https://paldo.example/events/paldo-meetup-abc23456")).toBe(true);
  });

  it("omits empty optional lines", () => {
    const m = buildMessage("new_event", { ...event, format: null, location: null, note: null }, url);
    expect(m).not.toContain("📍");
  });

  it("uses distinct headers for update and cancellation, and drops the note on cancellation", () => {
    expect(buildMessage("update", event, url)).toContain("📝 EVENT UPDATED");
    const c = buildMessage("cancelled", event, url);
    expect(c).toContain("⚠️ EVENT CANCELLED");
    expect(c).not.toContain("Bring a laptop");
  });

  it("links only to the Paldo event page and strips unsafe characters", () => {
    const m = buildMessage("new_event", { ...event, title: "Pal‭do\u0007" }, url + "/");
    expect(m).toContain("Paldo");
    expect(m).not.toMatch(/[‭\u0007]/);
    expect(eventPageUrl("https://x.test///", "s")).toBe("https://x.test/events/s");
  });
});

describe("whatsappShareUrl", () => {
  it("encodes the whole message", () => {
    const u = whatsappShareUrl("Hi & bye\nhttps://x.test/?a=1");
    expect(u.startsWith("https://wa.me/?text=")).toBe(true);
    expect(u).not.toContain("\n");
    expect(decodeURIComponent(u.slice("https://wa.me/?text=".length))).toBe("Hi & bye\nhttps://x.test/?a=1");
  });
});
