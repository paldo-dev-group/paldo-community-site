import { sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { eventLinkClicks } from "@/lib/db/schema";

/** Aggregate count per event per UTC day. No user, IP, or user-agent is stored. */
export async function recordOutboundClick(eventId: string, now: Date = new Date()): Promise<void> {
  const day = now.toISOString().slice(0, 10);
  await db
    .insert(eventLinkClicks)
    .values({ eventId, day, count: 1 })
    .onConflictDoUpdate({
      target: [eventLinkClicks.eventId, eventLinkClicks.day],
      set: { count: sql`${eventLinkClicks.count} + 1` },
    });
}
