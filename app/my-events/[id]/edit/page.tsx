import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { z } from "zod";
import { EventForm } from "@/components/site/event-form";
import { requireProfile } from "@/lib/auth/session";
import type { EventFormValues } from "@/lib/events/form";
import { getOwnEvent } from "@/lib/events/queries";
import { utcToZonedLocal } from "@/lib/events/time";
import { coverPublicUrl } from "@/lib/media/cover";
import { editEventAction } from "./actions";

export const metadata = { title: "Edit event" };

type Props = { params: Promise<{ id: string }> };

export default function EditPage({ params }: Props) {
  return (
    <main className="mx-auto w-full max-w-3xl flex flex-col gap-4">
      <h1 className="text-2xl font-bold tracking-tight">Edit event</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Editor params={params} />
      </Suspense>
    </main>
  );
}

async function Editor({ params }: Props) {
  await connection();
  const profile = await requireProfile();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const e = await getOwnEvent(profile.id, id.data);
  if (!e) notFound();

  const initial: EventFormValues = {
    url: e.url, title: e.title,
    startsAt: utcToZonedLocal(e.startsAt, e.timezone),
    endsAt: e.endsAt ? utcToZonedLocal(e.endsAt, e.timezone) : "",
    timezone: e.timezone, format: e.format ?? "", location: e.location ?? "", organizer: e.organizer ?? "", note: e.note ?? "",
    showAttribution: e.showAttribution, announceRequested: e.announceRequested,
  };
  const live = e.status === "published";
  // The owner changes the cover while the event waits for review, or while live if they publish without review.
  const coverEditable = e.status === "pending_review" || e.status === "changes_requested" || (live && (profile.canPublishDirectly || profile.role !== "member"));
  return (
    <>
      {live && !profile.canPublishDirectly && profile.role === "member" && (
        <p role="note" className="rounded-md border bg-muted p-3 text-sm">
          This event is live. Changes to the link, title, time, format, location or organizer are reviewed by a moderator first;
          the current version stays visible until then.
        </p>
      )}
      <EventForm
        action={editEventAction}
        initial={initial}
        submitLabel="Save changes"
        cover={coverEditable ? { existingSrc: e.coverPath ? coverPublicUrl(e.coverPath) : undefined } : undefined}
        extraFields={<input type="hidden" name="eventId" value={e.id} />}
      />
    </>
  );
}
