import { afterEach, describe, expect, it, vi } from "vitest";
import { isBlockedAddress } from "@/lib/events/preview/address";
import { fetchBytes, fetchHtml, IMAGE_MAX_BYTES, IMAGE_TYPES, type FetchDeps } from "@/lib/events/preview/fetch";
import sharp from "sharp";
import { fetchLinkDetails } from "@/lib/events/preview";
import { parsePreview } from "@/lib/events/preview/parse";

describe("isBlockedAddress", () => {
  const blocked = [
    "127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254",
    "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "::1", "::", "fe80::1", "fc00::1",
    "fd12::1", "::ffff:10.0.0.1", "::ffff:7f00:1", "64:ff9b::a00:1", "2002:7f00:1::1", "2001:0:4136:e378:8000:63bf:3fff:fdd2", "not-an-ip",
  ];
  const allowed = ["93.184.216.34", "172.15.0.1", "172.32.0.1", "2606:4700:4700::1111", "2002:5db8:d822::1"];

  it.each(blocked)("blocks %s", (ip) => expect(isBlockedAddress(ip)).toBe(true));
  it.each(allowed)("allows %s", (ip) => expect(isBlockedAddress(ip)).toBe(false));
});

const head = (inner: string) => `<html><head>${inner}</head><body></body></html>`;
const TZ = "Asia/Manila";

describe("parsePreview", () => {
  it("prefers og:title, then twitter:title, then <title>", () => {
    expect(parsePreview(head('<title>T</title><meta name="twitter:title" content="W"><meta property="og:title" content="O">'), TZ).title).toBe("O");
    expect(parsePreview(head('<title>T</title><meta name="twitter:title" content="W">'), TZ).title).toBe("W");
    expect(parsePreview(head("<title>T</title>"), TZ).title).toBe("T");
  });

  it("handles attribute order, quote styles and entities", () => {
    const html = head("<meta content='Tom &amp; Jerry&#39;s Night' property=og:title>");
    expect(parsePreview(html, TZ).title).toBe("Tom & Jerry's Night");
  });

  it("clips note to 280 and title to 120 characters", () => {
    const r = parsePreview(head(`<meta property="og:title" content="${"a".repeat(500)}"><meta property="og:description" content="${"b".repeat(500)}">`), TZ);
    expect(r.title).toHaveLength(120);
    expect(r.note).toHaveLength(280);
  });

  it("strips tags and ignores scripts, styles and comments", () => {
    const html = head('<!-- <meta property="og:title" content="Hidden"> --><script>var x = \'<meta property="og:title" content="Evil">\';</script><title><b>Hi</b><script>alert(1)</script> there</title>');
    expect(parsePreview(html, TZ).title).toBe("Hi there");
  });

  it("converts JSON-LD Event dates with an offset into the requested timezone", () => {
    const ld = '{"@context":"https://schema.org","@type":"Event","startDate":"2026-12-05T18:00:00+08:00","endDate":"2026-12-05T20:30:00+08:00","location":{"@type":"Place","name":"Ayala Hub"}}';
    const r = parsePreview(head(`<script type="application/ld+json">${ld}</script>`), TZ);
    expect(r.startsAt).toBe("2026-12-05T18:00");
    expect(r.endsAt).toBe("2026-12-05T20:30");
    expect(r.location).toBe("Ayala Hub");
    expect(parsePreview(head(`<script type="application/ld+json">${ld}</script>`), "UTC").startsAt).toBe("2026-12-05T10:00");
  });

  it("finds an Event inside @graph and arrays", () => {
    const ld = '{"@graph":[{"@type":"WebSite"},{"@type":["Event"],"startDate":"2026-12-05T18:00:00Z","location":"Online"}]}';
    const r = parsePreview(head(`<script type="application/ld+json">${ld}</script>`), TZ);
    expect(r.startsAt).toBe("2026-12-06T02:00");
    expect(r.location).toBe("Online");
  });

  describe("venue and street address", () => {
    const loc = (location: unknown) => {
      const ld = JSON.stringify({ "@type": "Event", startDate: "2026-12-05T18:00:00Z", location });
      return parsePreview(head(`<script type="application/ld+json">${ld.replace(/</g, "\\u003c")}</script>`), TZ).location;
    };
    it("joins the venue name with a structured street address (country left out)", () => {
      expect(loc({ "@type": "Place", name: "Co-Space", address: { "@type": "PostalAddress", streetAddress: "123 Ayala Ave", addressLocality: "Makati", addressRegion: "Metro Manila", addressCountry: "PH" } }))
        .toBe("Co-Space, 123 Ayala Ave, Makati, Metro Manila");
    });
    it("accepts the address as plain text, with or without a name", () => {
      expect(loc({ name: "Co-Space", address: "123 Ayala Ave, Makati" })).toBe("Co-Space, 123 Ayala Ave, Makati");
      expect(loc({ address: "123 Ayala Ave, Makati" })).toBe("123 Ayala Ave, Makati");
      expect(loc({ address: { streetAddress: "5 Rizal St", addressLocality: "Cebu" } })).toBe("5 Rizal St, Cebu");
    });
    it("does not repeat the name when the address already starts with it", () => {
      expect(loc({ name: "Co-Space", address: "Co-Space, 123 Ayala Ave" })).toBe("Co-Space, 123 Ayala Ave");
    });
    it("keeps the name and drops address parts that do not fit in 120 characters", () => {
      const out = loc({ name: "Co-Space", address: { streetAddress: "1 Short St", addressLocality: "L".repeat(200) } });
      expect(out).toBe("Co-Space, 1 Short St");
      expect(loc({ name: "N".repeat(300), address: "x" })?.length).toBe(120);
    });
    it("ignores odd shapes and non-text values", () => {
      expect(loc({ name: "Hub", address: { streetAddress: 42, addressLocality: { a: 1 } } })).toBe("Hub");
      expect(loc({ name: "Hub", address: [["x"]] })).toBe("Hub");
      expect(loc([{ name: "First", address: "A St" }, { name: "Second" }])).toBe("First, A St");
      expect(loc({ address: "\u202Eevil\u200B St" })).toBe("evil St");
    });
  });

  describe("repeated place names", () => {
    const loc = (location: unknown) => {
      const ld = JSON.stringify({ "@type": "Event", startDate: "2026-12-05T18:00:00Z", location });
      return parsePreview(head(`<script type="application/ld+json">${ld}</script>`), TZ).location;
    };
    it("folds a venue into a longer address that starts with its name", () => {
      expect(loc({ name: "SM Aura", address: "SM Aura Premier, 26th St" })).toBe("SM Aura Premier, 26th St");
      expect(loc({ name: "Co-Space", address: "Co-Space, 123 Ayala Ave" })).toBe("Co-Space, 123 Ayala Ave");
    });
    it("drops a place that an earlier part already named", () => {
      expect(loc({ name: "Caloocan, Philippines", address: { addressLocality: "Caloocan", addressRegion: "Metro Manila" } }))
        .toBe("Caloocan, Philippines, Metro Manila");
      expect(loc({ name: "Hub", address: "Makati, hub, MAKATI, Metro Manila" })).toBe("Hub, Makati, Metro Manila");
    });
  });

  describe("site suffix on titles", () => {
    const title = (t: string) => parsePreview(head(`<meta property="og:title" content="${t}">`), TZ).title;
    it("strips a trailing site name after a middle dot, pipe or dash", () => {
      expect(title("Sip &amp; Scale Dinner · Luma")).toBe("Sip & Scale Dinner");
      expect(title("Café Notion Philippines | Luma")).toBe("Café Notion Philippines");
      expect(title("Meet n8n - Eventbrite")).toBe("Meet n8n");
    });
    it("strips the page's own og:site_name, and clips the title after stripping", () => {
      const t = (inner: string) => parsePreview(head(inner), TZ).title;
      expect(t('<meta property="og:site_name" content="Dev Events"><meta property="og:title" content="Hack Night | Dev Events">')).toBe("Hack Night");
      expect(t(`<meta property="og:title" content="${"a".repeat(130)} · Luma">`)).toBe("a".repeat(120));
    });
    it("keeps titles whose separator is part of the name", () => {
      expect(title("Front-end Night")).toBe("Front-end Night");
      expect(title("AI · Data Meetup")).toBe("AI · Data Meetup");
      expect(title("Luma")).toBe("Luma");
    });
  });

  describe("organizer", () => {
    const org = (organizer: unknown) => {
      const ld = JSON.stringify({ "@type": "Event", startDate: "2026-12-05T18:00:00Z", organizer });
      return parsePreview(head(`<script type="application/ld+json">${ld}</script>`), TZ).organizer;
    };
    it("reads a named organization or person, or the first of a list", () => {
      expect(org({ "@type": "Organization", name: "Notion Philippines" })).toBe("Notion Philippines");
      expect(org([{ name: "n8n Community Events" }, { name: "Other" }])).toBe("n8n Community Events");
      expect(org("Sip & Scale Makati")).toBe("Sip & Scale Makati");
    });
    it("does not offer a web address as a name", () => {
      expect(org("https://lu.ma/notion-ph")).toBeUndefined();
      expect(org({ name: "http://example.com/x" })).toBeUndefined();
    });
    it("cleans and caps it, and ignores odd shapes", () => {
      expect(org({ name: "A".repeat(300) })?.length).toBe(80);
      expect(org({ name: "\u202Eevil\u200B Org" })).toBe("evil Org");
      expect(org({ name: 5 })).toBeUndefined();
      expect(org(null)).toBeUndefined();
      expect(org([])).toBeUndefined();
    });
  });

  it("never guesses a date that has no offset, or only a day", () => {
    for (const d of ["2026-12-05T18:00:00", "2026-12-05", "next friday"]) {
      const ld = JSON.stringify({ "@type": "Event", startDate: d });
      expect(parsePreview(head(`<script type="application/ld+json">${ld}</script>`), TZ).startsAt).toBeUndefined();
    }
  });

  it("does not throw on bad JSON-LD, empty input or garbage", () => {
    expect(parsePreview(head('<script type="application/ld+json">{nope</script>'), TZ)).toEqual({});
    expect(parsePreview("", TZ)).toEqual({});
    expect(parsePreview("\u0000\u0001<<<>>>", TZ)).toEqual({});
  });

  it("removes bidi and zero-width characters", () => {
    expect(parsePreview(head('<meta property="og:title" content="a\u202Eb\u200Bc">'), TZ).title).toBe("abc");
  });

  it("only reads the first 512 KB", () => {
    const html = head("<title>Early</title>" + "x".repeat(600_000) + '<meta property="og:title" content="Late">');
    expect(parsePreview(html, TZ).title).toBe("Early");
  });
});

async function* chunks(...parts: (string | Uint8Array)[]) {
  for (const p of parts) yield typeof p === "string" ? new TextEncoder().encode(p) : p;
}
type Reply = Awaited<ReturnType<FetchDeps["request"]>>;
const page = (html: string, extra: Partial<Reply> = {}): Reply =>
  ({ status: 200, contentType: "text/html; charset=utf-8", body: chunks(html), ...extra });

function fakeDeps(table: Record<string, string[]>, replies: Record<string, Reply | (() => Promise<Reply>)>) {
  const requests: { url: string; address: string }[] = [];
  const deps: FetchDeps = {
    resolve: async (host) => table[host] ?? [],
    request: async ({ url, address }) => {
      requests.push({ url: url.toString(), address });
      const r = replies[url.toString()];
      if (!r) throw new Error("no reply");
      return typeof r === "function" ? r() : r;
    },
  };
  return { deps, requests };
}

describe("fetchHtml", () => {
  afterEach(() => vi.useRealTimers());
  const PUBLIC = ["93.184.216.34"];

  it("fetches a public page and connects to the address that was checked", async () => {
    const { deps, requests } = fakeDeps({ "example.com": PUBLIC }, { "https://example.com/e": page("<title>Hi</title>") });
    const r = await fetchHtml("https://example.com/e", deps);
    expect(r).toEqual({ ok: true, html: "<title>Hi</title>", finalUrl: "https://example.com/e" });
    expect(requests).toEqual([{ url: "https://example.com/e", address: "93.184.216.34" }]);
  });

  it("refuses a host with any blocked address and never sends a request", async () => {
    const { deps, requests } = fakeDeps({ "evil.test": ["93.184.216.34", "10.0.0.1"] }, {});
    expect(await fetchHtml("https://evil.test/", deps)).toEqual({ ok: false, reason: "blocked" });
    expect(requests).toHaveLength(0);
  });

  it("refuses an IP-literal host, a custom port and non-https without resolving", async () => {
    const { deps, requests } = fakeDeps({}, {});
    for (const u of ["https://127.0.0.1/", "https://[::1]/", "https://example.com:8443/", "http://example.com/"]) {
      expect(await fetchHtml(u, deps)).toEqual({ ok: false, reason: "blocked" });
    }
    expect(requests).toHaveLength(0);
  });

  it("follows a redirect and checks the new host again", async () => {
    const { deps, requests } = fakeDeps(
      { "a.test": PUBLIC, "b.test": PUBLIC },
      { "https://a.test/": { status: 301, location: "https://b.test/x", body: chunks() }, "https://b.test/x": page("ok") },
    );
    const r = await fetchHtml("https://a.test/", deps);
    expect(r).toEqual({ ok: true, html: "ok", finalUrl: "https://b.test/x" });
    expect(requests.map((q) => q.url)).toEqual(["https://a.test/", "https://b.test/x"]);
  });

  it("resolves a relative Location against the current URL", async () => {
    const { deps } = fakeDeps(
      { "a.test": PUBLIC },
      { "https://a.test/one": { status: 302, location: "/two", body: chunks() }, "https://a.test/two": page("two") },
    );
    expect(await fetchHtml("https://a.test/one", deps)).toMatchObject({ ok: true, finalUrl: "https://a.test/two" });
  });

  it.each([
    ["http://b.test/", "http downgrade"],
    ["https://b.test:8443/", "other port"],
    ["https://internal.test/", "blocked address"],
  ])("refuses a redirect to %s (%s)", async (target) => {
    const { deps } = fakeDeps(
      { "a.test": PUBLIC, "b.test": PUBLIC, "internal.test": ["169.254.169.254"] },
      { "https://a.test/": { status: 302, location: target, body: chunks() } },
    );
    expect(await fetchHtml("https://a.test/", deps)).toEqual({ ok: false, reason: "blocked" });
  });

  it("gives up after 3 redirects", async () => {
    const hop = (n: number): Reply => ({ status: 302, location: `https://a.test/${n}`, body: chunks() });
    const { deps } = fakeDeps({ "a.test": PUBLIC }, {
      "https://a.test/": hop(1), "https://a.test/1": hop(2), "https://a.test/2": hop(3), "https://a.test/3": hop(4),
    });
    expect(await fetchHtml("https://a.test/", deps)).toEqual({ ok: false, reason: "too_many_redirects" });
  });

  it("stops reading a body larger than 512 KB", async () => {
    const big = new Uint8Array(300 * 1024);
    const { deps } = fakeDeps({ "a.test": PUBLIC }, { "https://a.test/": page("", { body: chunks(big, big) }) });
    expect(await fetchHtml("https://a.test/", deps)).toEqual({ ok: false, reason: "too_large" });
  });

  it("refuses non-HTML content", async () => {
    const { deps } = fakeDeps({ "a.test": PUBLIC }, { "https://a.test/": page("x", { contentType: "image/png" }) });
    expect(await fetchHtml("https://a.test/", deps)).toEqual({ ok: false, reason: "not_html" });
  });

  it.each([403, 404, 429, 500])("reports status %i as bad_status", async (status) => {
    const { deps } = fakeDeps({ "a.test": PUBLIC }, { "https://a.test/": page("x", { status }) });
    expect(await fetchHtml("https://a.test/", deps)).toEqual({ ok: false, reason: "bad_status" });
  });

  it("aborts a request that never answers after 5 seconds", async () => {
    vi.useFakeTimers();
    const { deps } = fakeDeps({ "a.test": PUBLIC }, { "https://a.test/": () => new Promise<Reply>(() => {}) });
    const pending = fetchHtml("https://a.test/", deps);
    await vi.advanceTimersByTimeAsync(5100);
    expect(await pending).toEqual({ ok: false, reason: "unreachable" });
  });

  it("aborts a body that stalls after 5 seconds", async () => {
    vi.useFakeTimers();
    async function* stall() { yield new TextEncoder().encode("<ti"); await new Promise(() => {}); }
    const { deps } = fakeDeps({ "a.test": PUBLIC }, { "https://a.test/": page("", { body: stall() }) });
    const pending = fetchHtml("https://a.test/", deps);
    await vi.advanceTimersByTimeAsync(5100);
    expect(await pending).toEqual({ ok: false, reason: "unreachable" });
  });

  it("treats a DNS failure as unreachable", async () => {
    const deps: FetchDeps = { resolve: async () => { throw new Error("ENOTFOUND"); }, request: async () => { throw new Error("no"); } };
    expect(await fetchHtml("https://nope.test/", deps)).toEqual({ ok: false, reason: "unreachable" });
  });
});

describe("fetchLinkDetails (page details)", () => {
  const PUBLIC = ["93.184.216.34"];
  const LD = '<script type="application/ld+json">{"@type":"Event","startDate":"2026-12-05T18:00:00+08:00"}</script>';

  it("rejects an invalid link without fetching", async () => {
    const { deps, requests } = fakeDeps({}, {});
    for (const u of ["", "http://a.test/", "https://127.0.0.1/", "not a url"]) {
      expect(await fetchLinkDetails(u, "Asia/Manila", deps)).toEqual({ ok: false, reason: "invalid_link" });
    }
    expect(requests).toHaveLength(0);
  });

  it("fetches the normalized link (tracking parameters removed)", async () => {
    const { deps, requests } = fakeDeps({ "lu.ma": PUBLIC }, { "https://lu.ma/e/abc?ref=friend": page("<title>X</title>") });
    const r = await fetchLinkDetails("https://lu.ma/e/abc?utm_source=fb&ref=friend#top", "Asia/Manila", deps);
    expect(r).toEqual({ ok: true, preview: { title: "X" } });
    expect(requests[0].url).toBe("https://lu.ma/e/abc?ref=friend");
  });

  it("returns title, note and date when the page has them", async () => {
    const html = `<head><meta property="og:title" content="Paldo Meetup">${LD}</head>`;
    const { deps } = fakeDeps({ "a.test": PUBLIC }, { "https://a.test/": page(html) });
    expect(await fetchLinkDetails("https://a.test/", "Asia/Manila", deps)).toEqual({
      ok: true, preview: { title: "Paldo Meetup", startsAt: "2026-12-05T18:00" },
    });
  });

  it("falls back to Asia/Manila for an unknown timezone", async () => {
    const { deps } = fakeDeps({ "a.test": PUBLIC }, { "https://a.test/": page(`<head>${LD}</head>`) });
    const r = await fetchLinkDetails("https://a.test/", "Mars/Olympus", deps);
    expect(r).toEqual({ ok: true, preview: { startsAt: "2026-12-05T18:00" } });
  });

  it("says unavailable when the page can't be fetched and nothing_found when it has no usable tags", async () => {
    const blocked = fakeDeps({ "a.test": ["10.0.0.1"] }, {});
    expect(await fetchLinkDetails("https://a.test/", "Asia/Manila", blocked.deps)).toEqual({ ok: false, reason: "unavailable" });
    const empty = fakeDeps({ "a.test": PUBLIC }, { "https://a.test/": page("<html><body>Login required</body></html>") });
    expect(await fetchLinkDetails("https://a.test/", "Asia/Manila", empty.deps)).toEqual({ ok: false, reason: "nothing_found" });
  });
});

describe("parsePreview on hostile pages (must stay fast)", () => {
  // Each input is a worst case for a backtracking regex: many openers, never a closer.
  const size = 200 * 1024;
  const cases: [string, string][] = [
    ["unterminated <meta", "<meta ".repeat(size / 6)],
    ["unterminated comments", "<!--".repeat(size / 4)],
    ["unterminated <title>", "<title>".repeat(size / 7)],
    ["unterminated <style>", "<style>".repeat(size / 7)],
    ["unterminated <script>", "<script>".repeat(size / 8)],
    ["unterminated <meta with one > at the very end", "<meta ".repeat(size / 6) + ">"],
    ["lone angle brackets", "<".repeat(size)],
    ["unclosed quotes in tags", "<meta content=\"".repeat(size / 15)],
    ["long whitespace in a tag", "<meta " + " ".repeat(size) + "x"],
  ];
  it.each(cases)("%s is handled in well under a second and never throws", (_name, html) => {
    const started = performance.now();
    expect(() => parsePreview(html, "Asia/Manila")).not.toThrow();
    expect(performance.now() - started).toBeLessThan(250);
  });

  it("handles a full-size 512 KB hostile page too", () => {
    const started = performance.now();
    parsePreview("<meta ".repeat(87_000) + ">", "Asia/Manila");
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("still reads a normal head that follows an unterminated comment-like prefix", () => {
    expect(parsePreview('<meta property="og:title" content="Ok"><!-- never closed', "Asia/Manila").title).toBe("Ok");
  });
});

describe("isBlockedAddress extra ranges", () => {
  it.each(["64:ff9b:1::1", "::ffff:0:10.0.0.1", "2001:db8::1", "3fff::1", "198.51.100.7", "203.0.113.9", "192.88.99.1"])(
    "blocks %s", (ip) => expect(isBlockedAddress(ip)).toBe(true),
  );
});

describe("fetchBytes (images)", () => {
  const PUBLIC = ["93.184.216.34"];
  const rules = { accept: "image/jpeg,image/png,image/webp", types: IMAGE_TYPES, maxBytes: 1000 };
  const bytes = (n: number) => new Uint8Array(n).fill(7);

  it("returns the bytes, content type and final URL of an allowed image, and asks for images", async () => {
    let accept = "";
    const deps: FetchDeps = {
      resolve: async () => PUBLIC,
      request: async (o) => { accept = o.accept; return { status: 200, contentType: "image/jpeg", body: chunks(bytes(400)) }; },
    };
    const r = await fetchBytes("https://cdn.test/a.jpg", rules, deps);
    expect(r).toMatchObject({ ok: true, contentType: "image/jpeg", finalUrl: "https://cdn.test/a.jpg" });
    expect(r.ok && r.bytes.byteLength).toBe(400);
    expect(accept).toBe("image/jpeg,image/png,image/webp");
  });

  it.each(["image/jpeg", "image/png", "image/webp", "IMAGE/PNG; charset=binary"])("accepts %s", async (contentType) => {
    const { deps } = fakeDeps({ "cdn.test": PUBLIC }, { "https://cdn.test/a": page("", { contentType, body: chunks(bytes(10)) }) });
    expect((await fetchBytes("https://cdn.test/a", rules, deps)).ok).toBe(true);
  });

  it.each(["text/html", "image/svg+xml", "image/gif", "image/avif", "application/octet-stream", ""])(
    "refuses %s as the wrong type", async (contentType) => {
      const { deps } = fakeDeps({ "cdn.test": PUBLIC }, { "https://cdn.test/a": page("", { contentType, body: chunks(bytes(10)) }) });
      expect(await fetchBytes("https://cdn.test/a", rules, deps)).toEqual({ ok: false, reason: "wrong_type" });
    },
  );

  it("stops at the byte limit it was given", async () => {
    const { deps } = fakeDeps({ "cdn.test": PUBLIC }, { "https://cdn.test/a": page("", { contentType: "image/png", body: chunks(bytes(600), bytes(600)) }) });
    expect(await fetchBytes("https://cdn.test/a", rules, deps)).toEqual({ ok: false, reason: "too_large" });
  });

  it("refuses a redirect to a blocked address before connecting", async () => {
    const { deps, requests } = fakeDeps(
      { "cdn.test": PUBLIC, "inside.test": ["169.254.169.254"] },
      { "https://cdn.test/a": { status: 302, location: "https://inside.test/x.png", body: chunks() } },
    );
    expect(await fetchBytes("https://cdn.test/a", rules, deps)).toEqual({ ok: false, reason: "blocked" });
    expect(requests.map((q) => q.url)).toEqual(["https://cdn.test/a"]);
  });

  it("allows images up to 5 MB by default for covers", () => {
    expect(IMAGE_MAX_BYTES).toBe(5 * 1024 * 1024);
  });

  it("keeps fetchHtml's own failure name for a non-HTML page", async () => {
    const { deps } = fakeDeps({ "a.test": PUBLIC }, { "https://a.test/": page("x", { contentType: "image/png" }) });
    expect(await fetchHtml("https://a.test/", deps)).toEqual({ ok: false, reason: "not_html" });
  });
});

describe("parsePreview cover image URL", () => {
  const BASE = "https://events.test/e/42";
  const img = (html: string, base: string | null = BASE) => parsePreview(head(html), TZ, base ?? undefined).image;

  it("reads og:image, and falls back to og:image:secure_url then twitter:image", () => {
    expect(img('<meta property="og:image" content="https://cdn.test/a.jpg">')).toBe("https://cdn.test/a.jpg");
    expect(img('<meta property="og:image" content="http://cdn.test/a.jpg"><meta property="og:image:secure_url" content="https://cdn.test/b.jpg">'))
      .toBe("https://cdn.test/b.jpg");
    expect(img('<meta name="twitter:image" content="https://cdn.test/t.png">')).toBe("https://cdn.test/t.png");
  });

  it("resolves relative and protocol-relative URLs against the page address", () => {
    expect(img('<meta property="og:image" content="/img/c.png">')).toBe("https://events.test/img/c.png");
    expect(img('<meta property="og:image" content="c.png">')).toBe("https://events.test/e/c.png");
    expect(img('<meta property="og:image" content="//cdn.test/p.webp">')).toBe("https://cdn.test/p.webp");
  });

  it("ignores relative URLs when the page address is unknown", () => {
    expect(img('<meta property="og:image" content="/img/c.png">', null)).toBeUndefined();
    expect(img('<meta property="og:image" content="https://cdn.test/a.jpg">', null)).toBe("https://cdn.test/a.jpg");
  });

  it.each(["http://cdn.test/a.jpg", "data:image/png;base64,AAAA", "javascript:alert(1)", "ftp://cdn.test/a.jpg", "https://user:pw@cdn.test/a.jpg", "", `https://cdn.test/${"a".repeat(2100)}`])(
    "never offers %s", (value) => {
      expect(img(`<meta property="og:image" content="${value}">`)).toBeUndefined();
    },
  );

  it("uses the Event image in JSON-LD (string, array, or object with url) when the meta tags have none", () => {
    for (const image of ["https://cdn.test/ld.jpg", ["https://cdn.test/ld.jpg", "https://cdn.test/other.jpg"], { "@type": "ImageObject", url: "https://cdn.test/ld.jpg" }]) {
      const ld = JSON.stringify({ "@type": "Event", startDate: "2026-12-05T18:00:00+08:00", image });
      expect(img(`<script type="application/ld+json">${ld}</script>`)).toBe("https://cdn.test/ld.jpg");
    }
  });

  it("prefers the meta image over JSON-LD", () => {
    const ld = JSON.stringify({ "@type": "Event", image: "https://cdn.test/ld.jpg" });
    expect(img(`<meta property="og:image" content="https://cdn.test/og.jpg"><script type="application/ld+json">${ld}</script>`))
      .toBe("https://cdn.test/og.jpg");
  });

  it("does not make an empty result look non-empty", () => {
    expect(parsePreview(head("<title>x</title>"), TZ, BASE)).toEqual({ title: "x" });
  });
});

describe("fetchLinkDetails (page details plus cover)", () => {
  const PUBLIC = ["93.184.216.34"];
  const PAGE = '<head><meta property="og:title" content="Paldo Meetup"><meta property="og:image" content="https://cdn.test/cover.png"></head>';
  const png = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: { r: 10, g: 140, b: 90 } } }).png().toBuffer();
  const image = async (w = 1300, h = 700, extra: Partial<Reply> = {}): Promise<Reply> =>
    ({ status: 200, contentType: "image/png", body: chunks(await png(w, h)), ...extra });

  it("returns the page details and a processed cover, without exposing the page's image address", async () => {
    const { deps, requests } = fakeDeps({ "a.test": PUBLIC, "cdn.test": PUBLIC }, {
      "https://a.test/e": page(PAGE), "https://cdn.test/cover.png": await image(),
    });
    const r = await fetchLinkDetails("https://a.test/e", "Asia/Manila", deps);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.preview).toEqual({ title: "Paldo Meetup" });
    expect(r.cover).toBeDefined();
    const meta = await sharp(r.cover!.large).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["webp", 1200, 630]);
    expect(requests.map((q) => q.url)).toEqual(["https://a.test/e", "https://cdn.test/cover.png"]);
  });

  it.each([
    ["a missing image", async () => ({ status: 404, contentType: "text/html", body: chunks("nope") }) as Reply],
    ["an HTML page instead of an image", async () => page("<html>login</html>")],
    ["a tiny logo", async () => image(120, 120)],
    ["an image that is not a real picture", async () => ({ status: 200, contentType: "image/png", body: chunks("not a png") }) as Reply],
  ])("still returns the details when the cover is %s", async (_name, reply) => {
    const { deps } = fakeDeps({ "a.test": PUBLIC, "cdn.test": PUBLIC }, { "https://a.test/e": page(PAGE), "https://cdn.test/cover.png": await reply() });
    const r = await fetchLinkDetails("https://a.test/e", "Asia/Manila", deps);
    expect(r).toEqual({ ok: true, preview: { title: "Paldo Meetup" } });
  });

  it("never connects to an image address that resolves to a private network", async () => {
    const { deps, requests } = fakeDeps({ "a.test": PUBLIC, "cdn.test": ["10.0.0.5"] }, { "https://a.test/e": page(PAGE) });
    const r = await fetchLinkDetails("https://a.test/e", "Asia/Manila", deps);
    expect(r).toEqual({ ok: true, preview: { title: "Paldo Meetup" } });
    expect(requests.map((q) => q.url)).toEqual(["https://a.test/e"]);
  });

  it("is still ok when the page has only a cover and no text details", async () => {
    const onlyImage = '<head><meta property="og:image" content="https://cdn.test/cover.png"></head>';
    const { deps } = fakeDeps({ "a.test": PUBLIC, "cdn.test": PUBLIC }, { "https://a.test/e": page(onlyImage), "https://cdn.test/cover.png": await image() });
    const r = await fetchLinkDetails("https://a.test/e", "Asia/Manila", deps);
    expect(r.ok && r.cover !== undefined && Object.keys(r.preview).length === 0).toBe(true);
  });

  it("keeps the same failures as fetchLinkDetails for bad links and unreadable pages", async () => {
    const { deps } = fakeDeps({ "a.test": ["10.0.0.1"] }, {});
    expect(await fetchLinkDetails("http://a.test/", "Asia/Manila", deps)).toEqual({ ok: false, reason: "invalid_link" });
    expect(await fetchLinkDetails("https://a.test/", "Asia/Manila", deps)).toEqual({ ok: false, reason: "unavailable" });
  });
});
