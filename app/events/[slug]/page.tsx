import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentProfile } from "@/lib/auth/session";
import { FORMAT_LABEL, STATUS_LABEL, formatEventWhen, hostnameOf, isPast } from "@/lib/events/present";
import { eventJsonLd, serializeJsonLd } from "@/lib/events/jsonld";
import { getEventBySlug } from "@/lib/events/queries";
import { eventUrl } from "@/lib/site";
import { AttendancePanel } from "./attendance";
import { RecapSection } from "./recaps";
import { Notice } from "@/components/site/notice";
import { EventCover } from "@/components/site/event-cover";
import { coverView } from "@/lib/events/cover-view";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ [k: string]: string | string[] | undefined }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await connection();
  const { slug } = await params;
  const event = await getEventBySlug(slug, null); // public view only: never leak private titles
  if (!event) return { title: "Event not found" };
  return {
    title: event.title,
    description: formatEventWhen(event.startsAt, event.endsAt, event.timezone),
    openGraph: {
      title: event.title,
      type: "website",
      ...(coverView(event) ? { images: [{ url: coverView(event)!.large, width: 1200, height: 630, alt: coverView(event)!.alt }] } : {}),
    },
  };
}

export default function EventPage({ params, searchParams }: Props) {
  return (
    <main className="mx-auto w-full max-w-3xl">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <EventDetail params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function EventDetail({ params, searchParams }: Props) {
  await connection();
  const { slug } = await params;
  const sp = await searchParams;
  const profile = await getCurrentProfile();
  const event = await getEventBySlug(slug, profile ? { id: profile.id, role: profile.role } : null);
  if (!event) notFound();

  const cancelled = event.status === "cancelled";
  return (
    <article className="flex flex-col gap-4">
      {/* Structured data only for public events (never for a private preview). */}
      {!event.viewerCanSeeNonPublic && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(eventJsonLd({ ...event, image: coverView(event)?.large }, eventUrl(event.slug))) }}
        />
      )}
      {event.viewerCanSeeNonPublic && (
        <p role="status" className="rounded-md border bg-muted p-3 text-sm">
          Only you and moderators can see this page. Status: <strong>{STATUS_LABEL[event.status]}</strong>.
        </p>
      )}
      {cancelled && (
        <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
          This event was cancelled.
        </p>
      )}
      {event.coverPath && (
        <figure className="flex flex-col gap-1">
          <EventCover event={event} size="large" />
          {coverView(event)?.credit && (
            <figcaption className="text-xs text-muted-foreground">
              Cover image from{" "}
              <a href={coverView(event)!.credit!.href} target="_blank" rel="noopener noreferrer nofollow" className="underline">
                {coverView(event)!.credit!.hostname}
              </a>
            </figcaption>
          )}
        </figure>
      )}
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {event.format && <Badge variant="secondary">{FORMAT_LABEL[event.format]}</Badge>}
          {event.isPaldoOrganized && <Badge>Paldo</Badge>}
        </div>
        <h1 className={`text-2xl font-bold tracking-tight ${cancelled ? "line-through" : ""}`}>{event.title}</h1>
        <p className="text-muted-foreground">
          <time dateTime={event.startsAt.toISOString()}>
            {formatEventWhen(event.startsAt, event.endsAt, event.timezone)}
          </time>
        </p>
        {event.location && <p className="text-muted-foreground">{event.location}</p>}
      </header>

      {event.note && <p className="whitespace-pre-line">{event.note}</p>}

      {!cancelled && event.status === "published" && (
        <div className="flex flex-col items-start gap-1">
          <a
            href={`/events/${event.slug}/go`}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className={buttonVariants({ size: "lg" })}
          >
            Open event page
          </a>
          <span className="text-xs text-muted-foreground">
            Opens {hostnameOf(event.url)} in a new tab. Paldo is not the organizer unless tagged.
          </span>
        </div>
      )}

      {!event.viewerCanSeeNonPublic && (
        <p className="text-sm">
          <a href={`/events/${event.slug}/calendar.ics`} className="underline underline-offset-2">Add to calendar (.ics)</a>
        </p>
      )}

      {event.status !== "cancelled" && !event.viewerCanSeeNonPublic && (
        <AttendancePanel eventId={event.id} slug={event.slug} viewer={profile} open={event.status === "published" && !isPast(event.startsAt, event.endsAt)} />
      )}
      <Notice msg={typeof sp.msg === "string" ? sp.msg : undefined} />
      {!event.viewerCanSeeNonPublic && <RecapSection event={event} viewer={profile} />}

      {event.sharedBy && (
        <p className="text-sm text-muted-foreground">Shared by {event.sharedBy.displayName}</p>
      )}
    </article>
  );
}
