import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { Notice } from "@/components/site/notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { pendingCleanupCount } from "@/lib/accounts/cleanup";
import { searchMembers } from "@/lib/accounts/queries";
import { requireRole } from "@/lib/auth/session";
import { reinstateMemberAction, runCleanupAction, suspendMemberAction } from "./actions";

export const metadata = { title: "Members" };

type SP = Promise<{ [k: string]: string | string[] | undefined }>;

export default function MembersPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-3xl flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight">Members</h1>
        <Link href="/moderation" className="text-sm underline">Back to review queue</Link>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <List searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function List({ searchParams }: { searchParams: SP }) {
  await connection();
  const actor = await requireRole("admin");
  const sp = await searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").slice(0, 40);
  const rows = await searchMembers(actor, q);
  const pendingCleanup = await pendingCleanupCount();
  const msg = typeof sp.msg === "string" ? sp.msg : undefined;

  return (
    <>
      <Notice msg={msg} />
      <p className="text-sm text-muted-foreground">
        Suspending stops a member from doing anything on the site. Events they already shared stay up, without their name.
        Every change is recorded.
      </p>
      {pendingCleanup > 0 && (
        <form action={runCleanupAction} className="flex flex-wrap items-center gap-3 rounded-md border p-3 text-sm">
          <p>{pendingCleanup} file or sign-in removal{pendingCleanup === 1 ? " is" : "s are"} still waiting after account deletions.</p>
          <Button type="submit" variant="outline">Run cleanup now</Button>
        </form>
      )}
      <form method="get" role="search" className="flex flex-wrap items-center gap-2">
        <label htmlFor="q" className="sr-only">Search members</label>
        <Input id="q" name="q" defaultValue={q} placeholder="Username or name" className="max-w-xs" />
        <Button type="submit" variant="outline">Search</Button>
      </form>
      {rows.length === 0 && <p className="text-sm text-muted-foreground">No members found.</p>}
      <ul className="flex flex-col gap-3">
        {rows.map((m) => (
          <li key={m.id} className="flex flex-col gap-3 rounded-lg border p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Link href={`/members/${m.username}`} className="font-medium underline">{m.displayName}</Link>
              <span className="text-sm text-muted-foreground">@{m.username}</span>
              {m.role !== "member" && <Badge variant="secondary">{m.role}</Badge>}
              {m.accountStatus === "suspended" && <Badge variant="destructive">Suspended</Badge>}
              {m.id === actor.id && <Badge variant="outline">You</Badge>}
            </div>
            {m.id !== actor.id && m.role !== "admin" && (m.accountStatus === "active" ? (
              <form action={suspendMemberAction} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="memberId" value={m.id} />
                <div className="flex flex-col gap-1">
                  <label htmlFor={`reason-${m.id}`} className="text-sm">Reason (kept in the audit log)</label>
                  <Input id={`reason-${m.id}`} name="reason" required minLength={3} maxLength={200} className="w-72" />
                </div>
                <Button type="submit" variant="destructive">Suspend</Button>
              </form>
            ) : (
              <form action={reinstateMemberAction}>
                <input type="hidden" name="memberId" value={m.id} />
                <Button type="submit" variant="outline">Reinstate</Button>
              </form>
            ))}
          </li>
        ))}
      </ul>
    </>
  );
}
