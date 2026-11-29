/** Public base URL of the site, without a trailing slash. Used for absolute links (calendar, sitemap, structured data). */
export function siteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL;
  // Calendar files, the sitemap and structured data carry absolute links: never let production publish localhost ones.
  if (!configured && process.env.NODE_ENV === "production") {
    throw new Error("NEXT_PUBLIC_APP_URL is not set");
  }
  return (configured ?? "http://localhost:3000").replace(/\/+$/, "");
}

export function eventUrl(slug: string): string {
  return `${siteUrl()}/events/${slug}`;
}
