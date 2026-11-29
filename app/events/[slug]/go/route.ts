import { NextResponse } from "next/server";
import { recordOutboundClick } from "@/lib/events/clicks";
import { getEventBySlug } from "@/lib/events/queries";

/** Outbound redirect. Uses only the stored URL; never fetches or follows user-supplied URLs. */
export async function GET(_req: Request, ctx: RouteContext<"/events/[slug]/go">) {
  const { slug } = await ctx.params;
  const event = await getEventBySlug(slug, null);
  if (!event || event.status !== "published" || !event.url.startsWith("https://")) {
    return new NextResponse("Not found", { status: 404 });
  }
  await recordOutboundClick(event.id).catch(() => {}); // counting must never block the redirect
  return NextResponse.redirect(event.url, 302);
}
