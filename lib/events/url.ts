// Event links are validated and normalized here. We never fetch these URLs (plan §6.2).

const TRACKING_PARAMS = new Set([
  "fbclid", "gclid", "dclid", "msclkid", "mc_cid", "mc_eid", "igshid",
  "yclid", "twclid", "_hsenc", "_hsmi",
]);

const MAX_URL_LENGTH = 2000;

export type EventUrlResult =
  | { ok: true; url: string; canonicalUrl: string }
  | { ok: false; error: string };

function isTracking(name: string): boolean {
  const n = name.toLowerCase();
  return n.startsWith("utm_") || TRACKING_PARAMS.has(n);
}

function looksLikeIp(host: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":") || host.startsWith("[");
}

export function parseEventUrl(input: string): EventUrlResult {
  const raw = input.trim();
  if (!raw) return { ok: false, error: "Enter the event link." };
  if (raw.length > MAX_URL_LENGTH) return { ok: false, error: "That link is too long." };
  if (/[\u0000-\u001f\u007f\s]/.test(raw)) return { ok: false, error: "That link isn't valid." };

  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return { ok: false, error: "That link isn't valid. It should start with https://" };
  }

  if (u.protocol !== "https:") return { ok: false, error: "The link must start with https://" };
  if (u.username || u.password) return { ok: false, error: "The link can't contain a login." };

  const host = u.hostname.toLowerCase();
  if (!host.includes(".") || host.endsWith(".") || host === "localhost" || looksLikeIp(host)) {
    return { ok: false, error: "Use the event's public web address." };
  }

  // Stored link: drop the fragment and tracking parameters, keep everything else as given.
  const kept = new URLSearchParams();
  for (const [k, v] of u.searchParams) if (!isTracking(k)) kept.append(k, v);
  const stored = new URL(u.toString());
  stored.hash = "";
  stored.search = kept.toString();

  // Canonical link (duplicate detection only): also ignore www, port, trailing slash, param order.
  const sorted = new URLSearchParams([...kept.entries()].sort(([a, av], [b, bv]) =>
    a === b ? av.localeCompare(bv) : a.localeCompare(b),
  ));
  const path = stored.pathname.length > 1 ? stored.pathname.replace(/\/+$/, "") : "";
  const query = sorted.toString();
  const canonicalHost = host.replace(/^www\./, "");
  const canonicalUrl = `https://${canonicalHost}${path}${query ? `?${query}` : ""}`.toLowerCase();

  return { ok: true, url: stored.toString(), canonicalUrl };
}
