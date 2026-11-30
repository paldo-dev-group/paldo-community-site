import { parseEventUrl } from "@/lib/events/url";
import { isValidTimeZone } from "@/lib/events/time";
import { processCover } from "@/lib/media/cover";
import { DEFAULT_TIMEZONE } from "@/lib/validation/event";
import { defaultDeps, fetchBytes, fetchHtml, IMAGE_MAX_BYTES, IMAGE_TYPES, type FetchDeps } from "./fetch";
import { parsePreview, type LinkPreview } from "./parse";

export type { LinkPreview } from "./parse";
export type FetchedCover = { large: Buffer; thumb: Buffer };
export type DetailsResult =
  | { ok: true; preview: Omit<LinkPreview, "image">; cover?: FetchedCover }
  | { ok: false; reason: "invalid_link" | "unavailable" | "nothing_found" };

/** Fetches the page's cover through the same hardened fetcher and re-encodes it. Any failure just means "no cover". */
async function fetchCover(imageUrl: string, deps: FetchDeps): Promise<FetchedCover | undefined> {
  const r = await fetchBytes(
    imageUrl,
    { accept: "image/jpeg,image/png,image/webp", types: IMAGE_TYPES, maxBytes: IMAGE_MAX_BYTES },
    deps,
  );
  if (!r.ok) return undefined;
  const processed = await processCover(Buffer.from(r.bytes));
  return processed.ok ? { large: processed.large, thumb: processed.thumb } : undefined;
}

/**
 * Validates a member's link, reads the page through the hardened fetcher, and, if the page names a cover image,
 * fetches and re-encodes that too. Stores nothing. The page's own image address is not passed on.
 */
export async function fetchLinkDetails(
  rawUrl: string,
  timezone: string,
  deps: FetchDeps = defaultDeps,
): Promise<DetailsResult> {
  const link = parseEventUrl(rawUrl);
  if (!link.ok) return { ok: false, reason: "invalid_link" };

  const page = await fetchHtml(link.url, deps);
  if (!page.ok) return { ok: false, reason: "unavailable" };

  const { image, ...preview } = parsePreview(
    page.html,
    isValidTimeZone(timezone) ? timezone : DEFAULT_TIMEZONE,
    page.finalUrl,
  );
  const cover = image ? await fetchCover(image, deps) : undefined;
  if (Object.keys(preview).length === 0 && !cover) return { ok: false, reason: "nothing_found" };
  return cover ? { ok: true, preview, cover } : { ok: true, preview };
}
