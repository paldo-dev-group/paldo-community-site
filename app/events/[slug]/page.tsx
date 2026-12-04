import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { getCurrentProfile } from "@/lib/auth/session";
import { formatEventWhen } from "@/lib/events/present";
import { eventJsonLd, serializeJsonLd } from "@/lib/events/jsonld";
import { getEventBySlug } from "@/lib/events/queries";
import { eventUrl } from "@/lib/site";
import { EventSummary } from "./event-summary";
import { RecapSection } from "./recaps";
import { Notice } from "@/components/site/notice";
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

  return (
    <article data-event-page={event.slug} className="flex flex-col gap-6">
      {/* Structured data only for public events (never for a private preview). */}
      {!event.viewerCanSeeNonPublic && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(eventJsonLd({ ...event, image: coverView(event)?.large }, eventUrl(event.slug))) }}
        />
      )}
      <EventSummary event={event} viewer={profile} headingLevel={1} />
      <Notice msg={typeof sp.msg === "string" ? sp.msg : undefined} />
      {!event.viewerCanSeeNonPublic && <RecapSection event={event} viewer={profile} />}

    </article>
  );
}
