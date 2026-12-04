import { Suspense } from "react";
import { connection } from "next/server";
import { Drawer } from "@/components/site/drawer";
import { getCurrentProfile } from "@/lib/auth/session";
import { getEventBySlug } from "@/lib/events/queries";
import { EventSummary } from "@/app/events/[slug]/event-summary";
import { Notice } from "@/components/site/notice";
import { isPast } from "@/lib/events/present";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ [k: string]: string | string[] | undefined }> };

/** Opened by a click on an event card: the details slide in over the list. A direct visit renders the full page instead. */
export default function EventDrawer({ params, searchParams }: Props) {
  return (
    <Drawer title="Event details">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <DrawerBody params={params} searchParams={searchParams} />
      </Suspense>
    </Drawer>
  );
}

async function DrawerBody({ params, searchParams }: Props) {
  await connection();
  const { slug } = await params;
  const sp = await searchParams;
  const profile = await getCurrentProfile();
  const event = await getEventBySlug(slug, profile ? { id: profile.id, role: profile.role } : null);
  if (!event) return <p>Event not found. It may have been removed.</p>;
  return (
    <div className="flex flex-col gap-6">
      <Notice msg={typeof sp.msg === "string" ? sp.msg : undefined} />
      <EventSummary event={event} viewer={profile} headingLevel={2} />
      {!event.viewerCanSeeNonPublic && (
        // A plain <a> on purpose: a full load shows the event's own page (recaps, photos) instead of reopening the drawer.
        <a href={`/events/${event.slug}`} className="text-sm font-medium underline underline-offset-2">
          {isPast(event.startsAt, event.endsAt) ? "See recaps & photos" : "Open full page"}
        </a>
      )}
    </div>
  );
}
