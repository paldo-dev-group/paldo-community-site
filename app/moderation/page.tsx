import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { EmptyState } from "@/components/site/event-card";
import { EventCover } from "@/components/site/event-cover";
import { Notice } from "@/components/site/notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getPendingNewEventJob } from "@/lib/announcements/service";
import { requireRole } from "@/lib/auth/session";
import { FORMAT_LABEL, STATUS_LABEL, formatEventWhen, hostnameOf } from "@/lib/events/present";
import {
  listManageableEvents, listPendingReview, listPendingRevisions, type EventRow, type RevisionItem,
} from "@/lib/events/queries";
import {
  approveAction, approveRevisionAction, removeCoverAction, cancelEventAction, rejectAction, rejectRevisionAction,
  requestChangesAction, restoreAction, unpublishAction,
} from "./actions";
import { ShareDialog } from "./share-dialog";

export const metadata = { title: "Review queue" };

type SP = Promise<{ [k: string]: string | string[] | undefined }>;

export default function ModerationPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-3xl flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight">Review queue</h1>
        <div className="flex gap-4 text-sm">
          <Link href="/moderation/reports" className="underline">Reports</Link>
          <Link href="/moderation/share-queue" className="underline">Go to share queue</Link>
        </div>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Queue searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const select = "h-10 rounded-lg border bg-background px-2 text-sm";

function AnnouncementSelect({ id = "announcement" }: { id?: string }) {
  return (
    <>
      <label htmlFor={id} className="sr-only">Announcement</label>
      <select id={id} name="announcement" defaultValue="announce_now" className={select}>
        <option value="announce_now">Announce now</option>
        <option value="digest">Weekly digest (no message yet)</option>
        <option value="none">Don&apos;t announce</option>
      </select>
    </>
  );
}

async function Queue({ searchParams }: { searchParams: SP }) {
  await connection();
  const actor = await requireRole("moderator");
  const sp = await searchParams;
  const [pending, revisions, manageable] = await Promise.all([
    listPendingReview(), listPendingRevisions(), listManageableEvents(),
  ]);
  const msg = typeof sp.msg === "string" ? sp.msg : undefined;
  const shareId = typeof sp.share === "string" && /^[0-9a-f-]{36}$/i.test(sp.share) ? sp.share : null;
  const shareJob = shareId ? await getPendingNewEventJob(actor, shareId) : null;

  return (
    <>
      <Notice msg={msg} />
      {shareJob && <ShareDialog job={shareJob} />}

      <section aria-labelledby="new" className="flex flex-col gap-3">
        <h2 id="new" className="text-lg font-semibold">New events ({pending.length})</h2>
        {pending.length === 0 && <EmptyState title="Nothing waiting for review" />}
        {pending.map((e) => (
          <article key={e.id} className="rounded-lg border p-4">
            {e.coverPath && (
              <div className="mb-3 flex max-w-sm flex-col gap-2">
                <EventCover event={e} size="thumb" />
                <form>
                  <input type="hidden" name="eventId" value={e.id} />
                  <Button type="submit" formAction={removeCoverAction} variant="outline" size="sm">Remove cover image</Button>
                </form>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">{e.title}</h3>
              {e.format && <Badge variant="secondary">{FORMAT_LABEL[e.format]}</Badge>}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{formatEventWhen(e.startsAt, e.endsAt, e.timezone)}</p>
            <p className="text-sm text-muted-foreground">
              Shared by {e.sharer}
            </p>
            <p className="mt-2 text-sm">
              <a href={e.url} target="_blank" rel="noopener noreferrer nofollow" className="underline">
                {hostnameOf(e.url)}
              </a>{" "}
              <span className="text-muted-foreground">(opens the shared link — check it before approving)</span>
            </p>
            {e.note && <p className="mt-1 text-sm">{e.note}</p>}
            <form className="mt-3 flex flex-wrap items-center gap-2">
              <input type="hidden" name="eventId" value={e.id} />
              <input type="hidden" name="version" value={e.updatedAt.toISOString()} />
              <Button type="submit" formAction={approveAction} size="sm">Approve</Button>
              <label htmlFor={`reason-${e.id}`} className="sr-only">Reason</label>
              <Input id={`reason-${e.id}`} name="reason" placeholder="Reason (needed to reject or ask for changes)" className="min-w-48 flex-1" />
              <Button type="submit" formAction={requestChangesAction} variant="outline" size="sm">Request changes</Button>
              <Button type="submit" formAction={rejectAction} variant="destructive" size="sm">Reject</Button>
            </form>
          </article>
        ))}
      </section>

      <section aria-labelledby="edits" className="flex flex-col gap-3">
        <h2 id="edits" className="text-lg font-semibold">Edits to live events ({revisions.length})</h2>
        {revisions.length === 0 && <EmptyState title="No edits waiting" />}
        {revisions.map((r) => <RevisionCard key={r.id} r={r} />)}
      </section>

      <section aria-labelledby="live" className="flex flex-col gap-3">
        <h2 id="live" className="text-lg font-semibold">Live and unpublished events</h2>
        {manageable.length === 0 && <EmptyState title="No live events" />}
        {manageable.map((e) => <ManageRow key={e.id} e={e} />)}
      </section>
    </>
  );
}

const FIELD_LABEL: Record<string, string> = {
  url: "Link", title: "Title", startsAt: "Starts", endsAt: "Ends", timezone: "Timezone", format: "Format", location: "Location", note: "Note",
};

function RevisionCard({ r }: { r: RevisionItem }) {
  const live = r.event as unknown as Record<string, unknown>;
  const changes = Object.keys(FIELD_LABEL)
    .filter((k) => k in r.proposed)
    .map((k) => ({ k, from: String(live[k] instanceof Date ? (live[k] as Date).toISOString() : (live[k] ?? "—")), to: String(r.proposed[k] ?? "—") }))
    .filter((c) => c.from !== c.to);
  return (
    <article className="rounded-lg border p-4">
      <h3 className="font-semibold">{r.event.title}</h3>
      <p className="text-sm text-muted-foreground">Edit by {r.author}</p>
      <dl className="mt-2 flex flex-col gap-1 text-sm">
        {changes.map((c) => (
          <div key={c.k}>
            <dt className="inline font-medium">{FIELD_LABEL[c.k]}: </dt>
            <dd className="inline"><span className="line-through text-muted-foreground">{c.from}</span> → {c.to}</dd>
          </div>
        ))}
      </dl>
      <form className="mt-3 flex flex-wrap items-center gap-2">
        <input type="hidden" name="revisionId" value={r.id} />
        <AnnouncementSelect id={`rann-${r.id}`} />
        <Button type="submit" formAction={approveRevisionAction} size="sm">Approve change</Button>
        <label htmlFor={`rreason-${r.id}`} className="sr-only">Reason</label>
        <Input id={`rreason-${r.id}`} name="reason" placeholder="Reason (needed to reject)" className="min-w-48 flex-1" />
        <Button type="submit" formAction={rejectRevisionAction} variant="destructive" size="sm">Reject</Button>
      </form>
    </article>
  );
}

function ManageRow({ e }: { e: EventRow }) {
  return (
    <article className="rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <a href={`/events/${e.slug}`} className="font-semibold hover:underline">{e.title}</a>
        <Badge variant={e.status === "published" ? "default" : "outline"}>{STATUS_LABEL[e.status]}</Badge>
      </div>
      {e.coverPath && (
        <form className="mt-2 flex items-center gap-3">
          <input type="hidden" name="eventId" value={e.id} />
          <div className="w-32"><EventCover event={e} size="thumb" /></div>
          <Button type="submit" formAction={removeCoverAction} variant="outline" size="sm">Remove cover image</Button>
        </form>
      )}
      <p className="text-sm text-muted-foreground">{formatEventWhen(e.startsAt, e.endsAt, e.timezone)}</p>
      <form className="mt-3 flex flex-wrap items-center gap-2">
        <input type="hidden" name="eventId" value={e.id} />
        {e.status === "published" ? (
          <>
            <label htmlFor={`mreason-${e.id}`} className="sr-only">Reason</label>
            <Input id={`mreason-${e.id}`} name="reason" placeholder="Reason" className="min-w-48 flex-1" />
            <Button type="submit" formAction={unpublishAction} variant="outline" size="sm">Unpublish</Button>
            <Button type="submit" formAction={cancelEventAction} variant="destructive" size="sm">Mark cancelled</Button>
          </>
        ) : (
          <Button type="submit" formAction={restoreAction} variant="outline" size="sm">Restore</Button>
        )}
      </form>
    </article>
  );
}
