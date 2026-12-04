import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { Notice } from "@/components/site/notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireRole } from "@/lib/auth/session";
import { REPORT_REASON_LABEL, listOpenReports } from "@/lib/reports/service";
import { dismissReportAction, hideReportedAction } from "./actions";

export const metadata = { title: "Reports" };

type SP = Promise<{ [k: string]: string | string[] | undefined }>;

export default function ReportsPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-3xl flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight">Reports</h1>
        <Link href="/moderation" className="text-sm underline">Back to review queue</Link>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Queue searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Queue({ searchParams }: { searchParams: SP }) {
  await connection();
  const actor = await requireRole("moderator");
  const sp = await searchParams;
  const rows = await listOpenReports(actor);
  const msg = typeof sp.msg === "string" ? sp.msg : undefined;

  return (
    <>
      <Notice msg={msg} />
      {rows.length === 0 && <p className="text-sm text-muted-foreground">No open reports.</p>}
      <ul className="flex flex-col gap-4">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-col gap-3 rounded-lg border p-4">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge variant={r.reason === "i_am_in_this_photo" ? "destructive" : "secondary"}>{REPORT_REASON_LABEL[r.reason]}</Badge>
              <span className="text-muted-foreground">
                reported by <Link href={`/members/${r.reporter.username}`} className="underline">{r.reporter.displayName}</Link>
              </span>
            </div>
            {r.details && <p className="whitespace-pre-line break-words text-sm">&ldquo;{r.details}&rdquo;</p>}

            {r.target ? (
              <div className="flex flex-col gap-2 rounded-md bg-muted p-3 text-sm">
                <p>
                  {r.target.kind === "recap_photo" ? "Photo" : "Recap post"} by{" "}
                  <Link href={`/members/${r.target.authorUsername}`} className="underline">{r.target.authorName}</Link> on{" "}
                  <Link href={`/events/${r.target.eventSlug}#recaps`} className="underline">{r.target.eventTitle}</Link>
                  {r.target.status !== "visible" && <> (currently {r.target.status})</>}
                </p>
                {r.target.bodyMd && <p className="whitespace-pre-line break-words">{r.target.bodyMd}</p>}
                <div className="flex flex-wrap gap-2">
                  {(r.target.photoId ? [r.target.photoId] : r.target.postPhotoIds ?? []).map((pid) => (
                    <a key={pid} href={`/api/recap-photos/${pid}?size=large`} target="_blank" rel="noopener noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element -- access-checked redirect to a private bucket */}
                      <img src={`/api/recap-photos/${pid}`} alt={r.target?.altText ?? "Reported photo"} className="size-24 rounded object-cover" referrerPolicy="no-referrer" />
                    </a>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">The reported item no longer exists. You can dismiss this report.</p>
            )}

            <div className="flex flex-wrap gap-2">
              <form action={hideReportedAction}>
                <input type="hidden" name="reportId" value={r.id} />
                <Button type="submit" size="sm" disabled={!r.target || r.target.status === "deleted"}>Hide it</Button>
              </form>
              <form action={dismissReportAction}>
                <input type="hidden" name="reportId" value={r.id} />
                <Button type="submit" size="sm" variant="outline">Dismiss report</Button>
              </form>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
