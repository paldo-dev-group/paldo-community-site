import { buildIcs } from "@/lib/events/ics";
import { getEventBySlug } from "@/lib/events/queries";
import { siteUrl } from "@/lib/site";

/** "Add to calendar" for one public event (published or cancelled). Everything else is a 404. */
export async function GET(_req: Request, ctx: RouteContext<"/events/[slug]/calendar.ics">) {
  const { slug } = await ctx.params;
  const event = await getEventBySlug(slug, null); // public view only
  if (!event || (event.status !== "published" && event.status !== "cancelled")) {
    return new Response("Not found", { status: 404, headers: { "cache-control": "public, s-maxage=60" } });
  }
  const body = buildIcs([event], { baseUrl: siteUrl(), calendarName: event.title });
  return new Response(body, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": `attachment; filename="paldo-${event.slug}.ics"`,
      "cache-control": "public, max-age=300, s-maxage=300",
    },
  });
}
