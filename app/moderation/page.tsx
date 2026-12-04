import { Ban, Search, SquareCheck, SquareX, Trash2, Undo2 } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ActionDialog } from "@/components/site/action-dialog";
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

export const metadata = { title: "Events for review" };

type SP = Promise<{ [k: string]: string | string[] | undefined }>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const VIEWS = [["review", "To review"], ["published", "Published"], ["unpublished", "Unpublished"]] as const;
type View = (typeof VIEWS)[number][0];

export default function ModerationPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
        <h1 className="text-2xl font-semibold tracking-tight">Events for review</h1>
        <Suspense fallback={null}>
          <Controls searchParams={searchParams} />
        </Suspense>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Queue searchParams={searchParams} />
      </Suspense>
      <p className="flex gap-4 text-sm">
        <Link href="/moderation/reports" className="underline">Reports</Link>
        <Link href="/moderation/share-queue" className="underline">Go to share queue</Link>
      </p>
    </main>
  );
}

async function readParams(searchParams: SP) {
  await connection();
  const sp = await searchParams;
  const v = one(sp.view);
  const view: View = v === "published" || v === "unpublished" ? v : "review";
  const q = (one(sp.q) ?? "").slice(0, 80);
  return { sp, view, q };
}

const pill = "inline-flex h-8 items-center rounded-[10px] px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

async function Controls({ searchParams }: { searchParams: SP }) {
  const { view, q } = await readParams(searchParams);
  return (
    <div className="flex flex-1 flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <nav aria-label="Queue" className="flex items-center gap-2">
        {VIEWS.map(([key, label]) => (
          <Link key={key} href={`/moderation?view=${key}`} aria-current={view === key ? "page" : undefined}
            className={`${pill} ${view === key ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
            {label}
          </Link>
        ))}
      </nav>
      <form method="get" role="search">
        <input type="hidden" name="view" value={view} />
        <div className="flex h-10 w-full items-center rounded-[6px] bg-[#f8fafc] text-[#101225] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring sm:w-[310px]">
          <label htmlFor="q" className="sr-only">Search events</label>
          <input id="q" name="q" type="search" defaultValue={q} placeholder="Search.."
            className="h-full min-w-0 flex-1 bg-transparent px-3 text-sm outline-none placeholder:text-[#5b5f73]" />
          <button type="submit" aria-label="Search" className="flex h-full items-center px-3 focus-visible:outline-2 focus-visible:outline-ring">
            <Search aria-hidden="true" className="size-5" />
          </button>
        </div>
      </form>
    </div>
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

const icon = "size-6";
const matches = (title: string, q: string) => title.toLowerCase().includes(q.trim().toLowerCase());

async function Queue({ searchParams }: { searchParams: SP }) {
  const { sp, view, q } = await readParams(searchParams);
  const actor = await requireRole("moderator");
  const msg = typeof sp.msg === "string" ? sp.msg : undefined;
  const shareId = typeof sp.share === "string" && /^[0-9a-f-]{36}$/i.test(sp.share) ? sp.share : null;
  const shareJob = shareId ? await getPendingNewEventJob(actor, shareId) : null;

  let grid: React.ReactNode;
  if (view === "review") {
    const [pending, revisions] = await Promise.all([listPendingReview(), listPendingRevisions()]);
    const p = pending.filter((e) => matches(e.title, q));
    const r = revisions.filter((x) => matches(x.event.title, q));
    grid = p.length + r.length === 0
      ? <EmptyState title={q ? "No events match your search" : "Nothing waiting for review"} />
      : <ul className="grid gap-4 md:grid-cols-2">
          {p.map((e) => <li key={e.id}><PendingCard e={e} /></li>)}
          {r.map((x) => <li key={x.id}><RevisionCard r={x} /></li>)}
        </ul>;
  } else {
    const manageable = (await listManageableEvents()).filter((e) => (view === "published" ? e.status === "published" : e.status === "unpublished") && matches(e.title, q));
    grid = manageable.length === 0
      ? <EmptyState title={q ? "No events match your search" : view === "published" ? "No live events" : "No unpublished events"} />
      : <ul className="grid gap-4 md:grid-cols-2">{manageable.map((e) => <li key={e.id}><ManageCard e={e} /></li>)}</ul>;
  }

  return (
    <>
      <Notice msg={msg} />
      {shareJob && <ShareDialog job={shareJob} />}
      {grid}
    </>
  );
}

/** Card frame from the design: cover left, amber title, details, and an icon row for the actions. */
function CardShell({ e, children, actions }: { e: EventRow; children?: React.ReactNode; actions: React.ReactNode }) {
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-md border border-foreground/90 bg-background sm:flex-row">
      <div className="sm:w-[31%] sm:shrink-0"><EventCover event={e} size="thumb" fill /></div>
      <div className="min-w-0 flex-1 p-3 sm:p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="line-clamp-2 text-xl font-medium text-highlight">
            <a href={`/events/${e.slug}`} className="hover:underline focus-visible:outline-2 focus-visible:outline-ring">{e.title}</a>
          </h2>
          {e.format && <Badge variant="secondary">{FORMAT_LABEL[e.format]}</Badge>}
          {e.status !== "pending_review" && <Badge variant={e.status === "published" ? "default" : "outline"}>{STATUS_LABEL[e.status]}</Badge>}
        </div>
        <p className="mt-1 text-sm">{formatEventWhen(e.startsAt, e.endsAt, e.timezone)}</p>
        {children}
        <div className="mt-2 flex flex-wrap items-center gap-1">{actions}</div>
      </div>
    </article>
  );
}

function RemoveCover({ e }: { e: EventRow }) {
  if (!e.coverPath) return null;
  return (
    <form>
      <input type="hidden" name="eventId" value={e.id} />
      <Button type="submit" formAction={removeCoverAction} variant="outline" size="sm">Remove cover image</Button>
    </form>
  );
}

function PendingCard({ e }: { e: EventRow & { sharer: string } }) {
  return (
    <CardShell
      e={e}
      actions={
        <>
          <ActionDialog label="Approve event" title="Approve and share" icon={<SquareCheck aria-hidden="true" className={icon} />}>
            <p className="text-sm">Publishes the event and shows the announcement to post in the Paldo Events WhatsApp group.</p>
            <form>
              <input type="hidden" name="eventId" value={e.id} />
              <input type="hidden" name="version" value={e.updatedAt.toISOString()} />
              <Button type="submit" formAction={approveAction}>Approve and share</Button>
            </form>
          </ActionDialog>
          <ActionDialog label="Decline event" title="Decline this event" icon={<SquareX aria-hidden="true" className={icon} />}>
            <form className="flex flex-col gap-3">
              <input type="hidden" name="eventId" value={e.id} />
              <label htmlFor={`reason-${e.id}`} className="text-sm">Reason (needed to reject or ask for changes)</label>
              <Input id={`reason-${e.id}`} name="reason" />
              <div className="flex flex-wrap gap-2">
                <Button type="submit" formAction={requestChangesAction} variant="outline">Request changes</Button>
                <Button type="submit" formAction={rejectAction} variant="destructive">Reject</Button>
              </div>
            </form>
          </ActionDialog>
          <RemoveCover e={e} />
        </>
      }
    >
      <p className="text-sm">Shared by {e.sharer}</p>
      {e.location && <p className="mt-1 text-sm">{e.location}</p>}
      <p className="mt-1 text-sm">
        <a href={e.url} target="_blank" rel="noopener noreferrer nofollow" className="underline">{hostnameOf(e.url)}</a>{" "}
        <span className="text-muted-foreground">(opens the shared link: check it before approving)</span>
      </p>
      {e.note && <p className="mt-1 line-clamp-3 text-sm">{e.note}</p>}
    </CardShell>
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
    <CardShell
      e={r.event}
      actions={
        <>
          <ActionDialog label="Approve change" title="Approve this change" icon={<SquareCheck aria-hidden="true" className={icon} />}>
            <form className="flex flex-col gap-3">
              <input type="hidden" name="revisionId" value={r.id} />
              <AnnouncementSelect id={`rann-${r.id}`} />
              <Button type="submit" formAction={approveRevisionAction}>Approve change</Button>
            </form>
          </ActionDialog>
          <ActionDialog label="Reject change" title="Reject this change" icon={<SquareX aria-hidden="true" className={icon} />}>
            <form className="flex flex-col gap-3">
              <input type="hidden" name="revisionId" value={r.id} />
              <label htmlFor={`rreason-${r.id}`} className="text-sm">Reason (needed to reject)</label>
              <Input id={`rreason-${r.id}`} name="reason" />
              <Button type="submit" formAction={rejectRevisionAction} variant="destructive">Reject</Button>
            </form>
          </ActionDialog>
        </>
      }
    >
      <p className="text-sm text-soft">Edit to a live event, by {r.author}</p>
      <dl className="mt-1 flex flex-col gap-1 text-sm">
        {changes.map((c) => (
          <div key={c.k}>
            <dt className="inline font-medium">{FIELD_LABEL[c.k]}: </dt>
            <dd className="inline"><span className="text-muted-foreground line-through">{c.from}</span> → {c.to}</dd>
          </div>
        ))}
      </dl>
    </CardShell>
  );
}

function ManageCard({ e }: { e: EventRow }) {
  const reasonForm = (action: (fd: FormData) => Promise<void>, button: string, variant: "outline" | "destructive") => (
    <form className="flex flex-col gap-3">
      <input type="hidden" name="eventId" value={e.id} />
      <label htmlFor={`mreason-${button}-${e.id}`} className="text-sm">Reason</label>
      <Input id={`mreason-${button}-${e.id}`} name="reason" />
      <Button type="submit" formAction={action} variant={variant}>{button}</Button>
    </form>
  );
  return (
    <CardShell
      e={e}
      actions={
        e.status === "published" ? (
          <>
            <ActionDialog label="Unpublish event" title="Unpublish this event" icon={<Trash2 aria-hidden="true" className={icon} />}>
              {reasonForm(unpublishAction, "Unpublish", "outline")}
            </ActionDialog>
            <ActionDialog label="Cancel event" title="Mark this event as cancelled" icon={<Ban aria-hidden="true" className={icon} />}>
              {reasonForm(cancelEventAction, "Mark cancelled", "destructive")}
            </ActionDialog>
            <RemoveCover e={e} />
          </>
        ) : (
          <ActionDialog label="Restore event" title="Restore this event" icon={<Undo2 aria-hidden="true" className={icon} />}>
            <p className="text-sm">Puts the event back on the site. No new announcement is created.</p>
            <form>
              <input type="hidden" name="eventId" value={e.id} />
              <Button type="submit" formAction={restoreAction}>Restore</Button>
            </form>
          </ActionDialog>
        )
      }
    />
  );
}
