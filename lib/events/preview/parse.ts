import { isValidTimeZone, utcToZonedLocal } from "@/lib/events/time";
import { cleanText, DEFAULT_TIMEZONE } from "@/lib/validation/event";

/** What we can offer to prefill. Every value is untrusted page content, cleaned and capped, plain text only. */
export type LinkPreview = {
  title?: string;
  note?: string;
  startsAt?: string; // "YYYY-MM-DDTHH:mm" in the requested timezone
  endsAt?: string;
  location?: string;
  organizer?: string; // who hosts the event, from the page's structured data
  image?: string; // absolute https address of a cover image; fetched later by the server, never shown directly
};

const MAX_INPUT = 512 * 1024;
const MAX = { title: 120, note: 280, location: 120, organizer: 80 } as const;

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,6});/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

function tidy(raw: string | undefined, max: number, multiline = false): string | undefined {
  if (!raw) return undefined;
  const t = cleanText(decodeEntities(raw.slice(0, max * 8)), multiline); // bound the work; entities can only shrink text
  return t ? t.slice(0, max).trim() || undefined : undefined;
}

function attributes(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  for (const m of raw.matchAll(re)) out[m[1].toLowerCase()] ??= m[2] ?? m[3] ?? m[4] ?? "";
  return out;
}

const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

function localTime(value: unknown, timeZone: string): string | undefined {
  if (typeof value !== "string" || !ISO_WITH_OFFSET.test(value.trim())) return undefined; // never guess a missing offset
  const d = new Date(value.trim());
  return Number.isNaN(d.getTime()) ? undefined : utcToZonedLocal(d, timeZone);
}

function isEventNode(node: Record<string, unknown>): boolean {
  const t = node["@type"];
  return (Array.isArray(t) ? t : [t]).some((x) => typeof x === "string" && x.endsWith("Event"));
}

function findEvent(node: unknown, depth = 0): Record<string, unknown> | undefined {
  if (depth > 6 || node === null || typeof node !== "object") return undefined;
  if (Array.isArray(node)) {
    for (const n of node.slice(0, 50)) {
      const f = findEvent(n, depth + 1);
      if (f) return f;
    }
    return undefined;
  }
  const obj = node as Record<string, unknown>;
  if (isEventNode(obj)) return obj;
  return findEvent(obj["@graph"], depth + 1);
}

/** Turns a page's image reference into an absolute https address, or nothing. Relative ones need the page address. */
function coverUrl(raw: unknown, base?: string): string | undefined {
  if (typeof raw !== "string") return undefined;
  const value = raw.trim();
  if (!value || value.length > MAX_IMAGE_URL) return undefined;
  try {
    const u = new URL(decodeEntities(value), base);
    if (u.protocol !== "https:" || u.username || u.password) return undefined;
    u.hash = "";
    return u.toString();
  } catch {
    return undefined; // not a URL, or a relative one with no page address to resolve it against
  }
}

function imageCandidates(image: unknown): unknown[] {
  if (Array.isArray(image)) return image.slice(0, 5).flatMap(imageCandidates);
  if (image && typeof image === "object") return [(image as { url?: unknown }).url];
  return [image];
}

const text = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

/** The pieces of a place, in reading order: venue name, then street, locality and region (the country is left out). */
function placeParts(loc: unknown): string[] {
  if (typeof loc === "string") return [loc];
  if (Array.isArray(loc)) return placeParts(loc[0]);
  if (!loc || typeof loc !== "object") return [];
  const place = loc as { name?: unknown; address?: unknown };
  const address = place.address;
  const addressParts =
    typeof address === "string"
      ? [address]
      : address && typeof address === "object" && !Array.isArray(address)
        ? [(address as Record<string, unknown>).streetAddress, (address as Record<string, unknown>).addressLocality, (address as Record<string, unknown>).addressRegion].map(text)
        : [];
  return [text(place.name), ...addressParts].filter((x): x is string => x !== undefined);
}

/** "Venue, street, city" kept within `max` characters: the venue always stays, later parts are dropped when they do not fit. */
function locationText(loc: unknown, max: number): string | undefined {
  const parts: string[] = [];
  const seen = new Set<string>();
  for (const raw of placeParts(loc)) {
    const part = tidy(raw, max);
    if (!part) continue;
    // Pages often repeat a place ("Caloocan, Philippines" then locality "Caloocan"): keep each comma-separated piece once.
    // An address that starts with the venue name ("SM Aura" then "SM Aura Premier, 26th St") replaces it.
    if (parts.length === 1 && part.toLowerCase().startsWith(parts[0].toLowerCase()) && part.length > parts[0].length) {
      seen.delete(parts[0].toLowerCase());
      parts.pop();
    }
    const fresh: string[] = [];
    for (const x of part.split(",").map((y) => y.trim())) {
      if (x && !seen.has(x.toLowerCase())) {
        seen.add(x.toLowerCase());
        fresh.push(x);
      }
    }
    if (fresh.length === 0) continue;
    parts.push(fresh.join(", "));
  }
  if (parts.length === 0) return undefined;
  let out = parts[0].slice(0, max).trim();
  for (const part of parts.slice(1)) {
    const next = `${out}, ${part}`;
    if (next.length > max) break;
    out = next;
  }
  return out;
}

/** The host's name: a plain string, a Person/Organization with a name, or the first of a list. */
function organizerName(org: unknown): string | undefined {
  const name = organizerText(org);
  return name && !/^\s*https?:/i.test(name) ? name : undefined; // a web address is not a name
}

function organizerText(org: unknown, depth = 0): string | undefined {
  if (typeof org === "string") return org;
  if (depth > 1) return undefined;
  if (Array.isArray(org)) return organizerText(org[0], depth + 1);
  if (org && typeof org === "object") return text((org as { name?: unknown }).name);
  return undefined;
}

/** Sites that add their own name to every page title, which would otherwise end up in the event title. */
const SITE_NAMES = new Set(["luma", "lu.ma", "eventbrite", "meetup", "facebook", "partiful", "eventbrite.com", "meetup.com"]);

function withoutSiteName(title: string, siteName?: string): string {
  const m = /^(.+?)\s+(?:·|\||[-–—])\s+([^·|\-–—]+)$/.exec(title);
  if (!m) return title;
  const suffix = m[2].trim().toLowerCase();
  const known = SITE_NAMES.has(suffix) || (siteName !== undefined && suffix === siteName.trim().toLowerCase());
  return known ? m[1].trim() : title;
}

const MAX_IMAGE_URL = 2000;
const MAX_TAG = 8192; // tags longer than this are skipped, not parsed
const ASCII_UPPER = /[A-Z]/g;

type Scan = { metas: Record<string, string>; title: string; ld: string[] };

/**
 * One pass over the page, using only indexOf and a single cursor, so every character is looked at a bounded number of
 * times. Pages are hostile input: nothing here may backtrack, and an opener that never closes simply ends the scan.
 */
function scan(html: string): Scan {
  const text = html.slice(0, MAX_INPUT);
  const lower = text.replace(ASCII_UPPER, (c) => String.fromCharCode(c.charCodeAt(0) + 32)); // same length as text
  const out: Scan = { metas: {}, title: "", ld: [] };
  const titleParts: string[] = [];
  let inTitle = false;
  let i = 0;
  let budget = text.length * 2 + 65536; // total characters we may spend hunting for tag ends: keeps the whole scan linear

  while (i < text.length) {
    const lt = text.indexOf("<", i);
    if (lt === -1) {
      if (inTitle) titleParts.push(text.slice(i));
      break;
    }
    if (inTitle && lt > i) titleParts.push(text.slice(i, lt));

    if (lower.startsWith("<!--", lt)) {
      const end = lower.indexOf("-->", lt + 4);
      if (end === -1) break; // unterminated comment: nothing after it can be trusted
      i = end + 3;
      continue;
    }

    // Tag name: optional "/", then ASCII letters.
    let nameStart = lt + 1;
    const closing = lower[nameStart] === "/";
    if (closing) nameStart++;
    let nameEnd = nameStart;
    while (nameEnd < lower.length && lower.charCodeAt(nameEnd) >= 97 && lower.charCodeAt(nameEnd) <= 122) nameEnd++;
    if (nameEnd === nameStart) {
      i = lt + 1; // a stray "<"
      continue;
    }
    const name = lower.slice(nameStart, nameEnd);

    // Find the closing ">" while respecting quotes. Gives up (ends the scan) if there is none.
    let end = -1;
    let quote = "";
    let k = nameEnd;
    for (; k < text.length && k - lt <= MAX_TAG + 1; k++) {
      const ch = text[k];
      if (quote) {
        if (ch === quote) quote = "";
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === ">") {
        end = k;
        break;
      }
    }
    budget -= k - lt;
    if (budget < 0) break; // far more tag-hunting than any real page needs
    if (end === -1) {
      // Too long or never closed. Skip this "<" and keep looking; later tags may be fine.
      i = lt + 1;
      continue;
    }
    const attrs = text.slice(nameEnd, end);
    i = end + 1;

    if (closing) {
      if (name === "title") inTitle = false;
      continue;
    }
    if (name === "script" || name === "style") {
      const close = lower.indexOf(`</${name}`, i);
      const body = text.slice(i, close === -1 ? text.length : close);
      if (name === "script" && /application\/ld\+json/i.test(attrs) && out.ld.length < 10) out.ld.push(body);
      if (close === -1) break;
      const closeEnd = lower.indexOf(">", close);
      if (closeEnd === -1) break;
      i = closeEnd + 1;
      continue;
    }
    if (name === "title") inTitle = true;
    else if (name === "meta") {
      const a = attributes(attrs);
      const key = (a.property ?? a.name ?? "").toLowerCase();
      if (key && a.content !== undefined) out.metas[key] ??= a.content;
    }
  }
  out.title = titleParts.join(" ");
  return out;
}

/** Reads title, description and event details from the first 512 KB of a page. Never throws. */
export function parsePreview(html: string, timezone: string, baseUrl?: string): LinkPreview {
  const tz = isValidTimeZone(timezone) ? timezone : DEFAULT_TIMEZONE;
  const preview: LinkPreview = {};
  try {
    const { metas, title: titleText, ld } = scan(html);

    const rawTitle = tidy(metas["og:title"] ?? metas["twitter:title"] ?? titleText, MAX.title * 2);
    const title = rawTitle ? withoutSiteName(rawTitle, tidy(metas["og:site_name"], 40)).slice(0, MAX.title).trim() || undefined : undefined;
    const note = tidy(metas["og:description"] ?? metas["twitter:description"] ?? metas.description, MAX.note, true);
    if (title) preview.title = title;
    if (note) preview.note = note;
    for (const key of ["og:image", "og:image:secure_url", "twitter:image", "twitter:image:src"]) {
      const image = coverUrl(metas[key], baseUrl);
      if (image) {
        preview.image = image;
        break;
      }
    }

    for (const block of ld) {
      let data: unknown;
      try {
        data = JSON.parse(block);
      } catch {
        continue;
      }
      const ev = findEvent(data);
      if (!ev) continue;
      const startsAt = localTime(ev.startDate, tz);
      const endsAt = localTime(ev.endDate, tz);
      const location = locationText(ev.location, MAX.location);
      if (startsAt) preview.startsAt = startsAt;
      if (startsAt && endsAt) preview.endsAt = endsAt;
      if (location) preview.location = location;
      const organizer = tidy(organizerName(ev.organizer), MAX.organizer);
      if (organizer) preview.organizer = organizer;
      if (!preview.image) {
        for (const candidate of imageCandidates(ev.image)) {
          const image = coverUrl(candidate, baseUrl);
          if (image) {
            preview.image = image;
            break;
          }
        }
      }
      break;
    }
  } catch {
    return {};
  }
  return preview;
}
