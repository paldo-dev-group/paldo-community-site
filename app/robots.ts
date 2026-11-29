import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Not for search engines: member areas, moderation, API routes, outbound redirects and sign-in.
      disallow: ["/api/", "/moderation", "/settings", "/my-events", "/share", "/onboarding", "/sign-in", "/auth", "/members", "/events/*/go"],
    },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
