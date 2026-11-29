// Social link detection runs on the server using the parsed hostname (never substring matching).

export const SOCIAL_PLATFORMS = [
  "github", "gitlab", "linkedin", "x", "facebook", "instagram", "threads", "bluesky",
  "youtube", "tiktok", "devto", "medium", "hashnode", "stackoverflow", "dribbble",
  "behance", "discord", "website",
] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export const MAX_SOCIAL_LINKS = 10;
export const MAX_SOCIAL_URL_LENGTH = 300;

type Rule = {
  platform: Exclude<SocialPlatform, "website">;
  label: string;
  /** Exact hostnames (a leading `www.` is also accepted). */
  hosts: string[];
  /** Approved subdomain parents: `foo.medium.com` matches `medium.com`. */
  subdomainOf?: string[];
};

// Extend by adding a rule here (plan §9.3).
const RULES: Rule[] = [
  { platform: "github", label: "GitHub", hosts: ["github.com"] },
  { platform: "gitlab", label: "GitLab", hosts: ["gitlab.com"] },
  { platform: "linkedin", label: "LinkedIn", hosts: ["linkedin.com"] },
  { platform: "x", label: "X", hosts: ["x.com", "twitter.com"] },
  { platform: "facebook", label: "Facebook", hosts: ["facebook.com", "fb.com"] },
  { platform: "instagram", label: "Instagram", hosts: ["instagram.com"] },
  { platform: "threads", label: "Threads", hosts: ["threads.net", "threads.com"] },
  { platform: "bluesky", label: "Bluesky", hosts: ["bsky.app"] },
  { platform: "youtube", label: "YouTube", hosts: ["youtube.com", "youtu.be"] },
  { platform: "tiktok", label: "TikTok", hosts: ["tiktok.com"] },
  { platform: "devto", label: "DEV", hosts: ["dev.to"] },
  { platform: "medium", label: "Medium", hosts: ["medium.com"], subdomainOf: ["medium.com"] },
  { platform: "hashnode", label: "Hashnode", hosts: ["hashnode.com"], subdomainOf: ["hashnode.dev"] },
  { platform: "stackoverflow", label: "Stack Overflow", hosts: ["stackoverflow.com"] },
  { platform: "dribbble", label: "Dribbble", hosts: ["dribbble.com"] },
  { platform: "behance", label: "Behance", hosts: ["behance.net"] },
  { platform: "discord", label: "Discord", hosts: ["discord.gg", "discord.com"] },
];

export const PLATFORM_LABEL: Record<SocialPlatform, string> = {
  ...(Object.fromEntries(RULES.map((r) => [r.platform, r.label])) as Record<Exclude<SocialPlatform, "website">, string>),
  website: "Website",
};

/** Exact-match hostname detection. `github.com.evil.example` is a website, not GitHub. */
export function detectPlatform(hostname: string): SocialPlatform {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  const bare = host.startsWith("www.") ? host.slice(4) : host;
  for (const r of RULES) {
    if (r.hosts.includes(bare)) return r.platform;
    if (r.subdomainOf?.some((parent) => bare.endsWith(`.${parent}`) && bare.length > parent.length + 1)) return r.platform;
  }
  return "website";
}

export type SocialLinkResult =
  | { ok: true; url: string; platform: SocialPlatform; dedupeKey: string }
  | { ok: false; error: string };

const BAD_CHARS = /[\s\u0000-\u001f\u007f​-‏‪-‮⁠﻿]/;
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/**
 * Validates a pasted social link. Accepts `github.com/me` (https is assumed) but rejects
 * explicit http:, javascript:, data:, credentials, IP addresses and local hosts.
 */
export function parseSocialLink(input: string): SocialLinkResult {
  const raw = input.trim();
  if (!raw) return { ok: false, error: "Enter a link." };
  if (raw.length > MAX_SOCIAL_URL_LENGTH) return { ok: false, error: `Links can be up to ${MAX_SOCIAL_URL_LENGTH} characters.` };
  if (BAD_CHARS.test(raw)) return { ok: false, error: "That link has spaces or hidden characters." };

  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(raw);
  const looksLikeHostPort = /^[^/?#:]+:\d+(\/|$)/.test(raw); // "example.com:8080/x" is not a scheme
  if (scheme && !looksLikeHostPort && !/^https:\/\//i.test(raw)) {
    return { ok: false, error: "Only https:// links are allowed." };
  }
  const withScheme = /^https:\/\//i.test(raw) ? raw : `https://${raw}`;

  let url: URL;
  try { url = new URL(withScheme); } catch { return { ok: false, error: "That doesn't look like a valid link." }; }

  if (url.protocol !== "https:") return { ok: false, error: "Only https:// links are allowed." };
  if (url.username || url.password) return { ok: false, error: "Links can't contain a username or password." };
  if (url.port) return { ok: false, error: "Links with a custom port aren't allowed." };

  const host = url.hostname.toLowerCase();
  if (!host.includes(".") || host === "localhost" || host.endsWith(".localhost") || IPV4.test(host) || host.includes(":") || host.includes("[")) {
    return { ok: false, error: "Enter a public website address." };
  }
  url.hash = "";
  const normalized = url.toString();
  if (normalized.length > MAX_SOCIAL_URL_LENGTH) return { ok: false, error: `Links can be up to ${MAX_SOCIAL_URL_LENGTH} characters.` };

  const path = url.pathname.replace(/\/+$/, "").toLowerCase();
  const dedupeKey = `${host.replace(/^www\./, "")}${path}${url.search.toLowerCase()}`;
  return { ok: true, url: normalized, platform: detectPlatform(host), dedupeKey };
}

// No "me": that is an identity-verification signal and members can point links anywhere.
// "noreferrer" keeps the member-only profile address out of the Referer header.
export const SOCIAL_LINK_REL = "nofollow noopener noreferrer ugc";
