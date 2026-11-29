import { connection } from "next/server";
import { listPublicEvents } from "@/lib/events/queries";
import { siteUrl } from "@/lib/site";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Public pages only: no profiles (members-only), no moderation, no member areas.
 * A route handler (not sitemap.ts) so it can send cache headers: crawlers hit this often.
 * Capped at 500 upcoming + 500 past events; add a sitemap index if the site outgrows that.
 */
export async function GET() {
  await connection(); // per request, never frozen at build time
  const base = siteUrl();
  const [upcoming, past] = await Promise.all([
    listPublicEvents({ when: "upcoming", limit: 500 }),
    listPublicEvents({ when: "past", limit: 500 }),
  ]);
  const urls = [
    `<url><loc>${esc(base)}</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`,
    `<url><loc>${esc(base)}/events</loc><changefreq>daily</changefreq><priority>0.9</priority></url>`,
    `<url><loc>${esc(base)}/privacy</loc><changefreq>yearly</changefreq><priority>0.3</priority></url>`,
    `<url><loc>${esc(base)}/guidelines</loc><changefreq>yearly</changefreq><priority>0.3</priority></url>`,
    ...[...upcoming, ...past].map(
      (e) => `<url><loc>${esc(`${base}/events/${e.slug}`)}</loc><lastmod>${e.updatedAt.toISOString()}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>`,
    ),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
  return new Response(xml, {
    headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=300, s-maxage=300" },
  });
}
