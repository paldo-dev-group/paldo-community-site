import { connection } from "next/server";
import { buildIcs } from "@/lib/events/ics";
import { listPublicEvents } from "@/lib/events/queries";
import { siteUrl } from "@/lib/site";

/** Subscribable calendar of upcoming published events. Public data only. */
export async function GET() {
  await connection(); // read the database per request, never at build time
  const events = await listPublicEvents({ when: "upcoming", includeCancelled: true, limit: 200 });
  const body = buildIcs(events, { baseUrl: siteUrl(), calendarName: "Paldo Developers Group events" });
  return new Response(body, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "cache-control": "public, max-age=300, s-maxage=300",
    },
  });
}
