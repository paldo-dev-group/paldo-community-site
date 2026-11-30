import { checkRateLimit } from "@/lib/rate-limit";
import type { FetchDeps } from "./fetch";
import { fetchLinkPreview, type LinkPreview } from "./index";

export type MemberPreviewFailure = "rate_limited" | "invalid_link" | "unavailable" | "nothing_found";
export type MemberPreviewResult =
  | { ok: true; preview: LinkPreview }
  | { ok: false; reason: MemberPreviewFailure; message: string };

const MESSAGES = {
  rate_limited: "You've used link fill a lot. Please wait a few minutes.",
  invalid_link: "That link isn't valid. It should start with https://",
  unavailable: "We couldn't read details from that page. Please fill them in yourself.",
  nothing_found: "We couldn't read details from that page. Please fill them in yourself.",
} as const;

/** One use of "Fill from link" by a member: spends their budget first, then fetches. Returns a message fit to show. */
export async function previewLinkForMember(
  memberId: string,
  rawUrl: string,
  timezone: string,
  deps?: FetchDeps,
): Promise<MemberPreviewResult> {
  const limit = await checkRateLimit(memberId, "linkPreview");
  if (!limit.ok) return { ok: false, reason: "rate_limited", message: MESSAGES.rate_limited };
  const r = await fetchLinkPreview(rawUrl, timezone, deps);
  return r.ok ? r : { ok: false, reason: r.reason, message: MESSAGES[r.reason] };
}
