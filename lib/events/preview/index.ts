import { parseEventUrl } from "@/lib/events/url";
import { isValidTimeZone } from "@/lib/events/time";
import { DEFAULT_TIMEZONE } from "@/lib/validation/event";
import { defaultDeps, fetchHtml, type FetchDeps } from "./fetch";
import { parsePreview, type LinkPreview } from "./parse";

export type { LinkPreview } from "./parse";
export type PreviewResult =
  | { ok: true; preview: LinkPreview }
  | { ok: false; reason: "invalid_link" | "unavailable" | "nothing_found" };

/** Validates a member's link, fetches the page through the hardened fetcher, and reads what it can offer. Stores nothing. */
export async function fetchLinkPreview(
  rawUrl: string,
  timezone: string,
  deps: FetchDeps = defaultDeps,
): Promise<PreviewResult> {
  const link = parseEventUrl(rawUrl);
  if (!link.ok) return { ok: false, reason: "invalid_link" };

  const page = await fetchHtml(link.url, deps);
  if (!page.ok) return { ok: false, reason: "unavailable" };

  const preview = parsePreview(page.html, isValidTimeZone(timezone) ? timezone : DEFAULT_TIMEZONE, page.finalUrl);
  return Object.keys(preview).length === 0 ? { ok: false, reason: "nothing_found" } : { ok: true, preview };
}
