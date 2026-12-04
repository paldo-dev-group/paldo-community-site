import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { EmptyState } from "@/components/site/event-card";
import { Notice } from "@/components/site/notice";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listPendingJobs } from "@/lib/announcements/service";
import { requireRole } from "@/lib/auth/session";
import { markPostedAction, skipJobAction } from "../actions";

export const metadata = { title: "Share queue" };

type SP = Promise<{ [k: string]: string | string[] | undefined }>;

const TYPE_LABEL = { new_event: "New event", update: "Update", cancelled: "Cancellation", digest: "Digest" } as const;

export default function ShareQueuePage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-3xl flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight">Share queue</h1>
        <Link href="/moderation" className="text-sm underline">Back to review queue</Link>
      </div>
      <p className="text-sm text-muted-foreground">
        Open WhatsApp with the message ready, choose the group, send it yourself, then mark it as posted here.
      </p>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Jobs searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Jobs({ searchParams }: { searchParams: SP }) {
  await connection();
  const actor = await requireRole("moderator");
  const sp = await searchParams;
  const jobs = await listPendingJobs(actor);
  return (
    <>
      <Notice msg={typeof sp.msg === "string" ? sp.msg : undefined} />
      {jobs.length === 0 && <EmptyState title="Nothing to share right now" />}
      {jobs.map((j) => (
        <article key={j.id} className="rounded-lg border p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">{j.eventTitle}</h2>
            <Badge variant="secondary">{TYPE_LABEL[j.type]}</Badge>
            <Badge variant="outline">{j.destinationLabel}</Badge>
          </div>
          <pre className="mt-2 whitespace-pre-wrap rounded-md bg-muted p-3 text-sm font-sans">{j.text}</pre>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <a href={j.shareUrl} target="_blank" rel="noopener noreferrer" className={buttonVariants({ size: "sm" })}>
              Open in WhatsApp
            </a>
            <form action={markPostedAction}>
              <input type="hidden" name="jobId" value={j.id} />
              <Button type="submit" variant="outline" size="sm">Mark as posted</Button>
            </form>
            <form action={skipJobAction} className="flex items-center gap-2">
              <input type="hidden" name="jobId" value={j.id} />
              <label htmlFor={`skip-${j.id}`} className="sr-only">Skip reason</label>
              <Input id={`skip-${j.id}`} name="reason" placeholder="Reason (optional)" className="w-44" />
              <Button type="submit" variant="ghost" size="sm">Skip</Button>
            </form>
          </div>
        </article>
      ))}
    </>
  );
}
