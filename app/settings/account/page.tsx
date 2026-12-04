import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { Notice } from "@/components/site/notice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireProfileOrSuspended } from "@/lib/auth/session";
import { deleteAccountAction } from "./actions";

export const metadata = { title: "Your account" };

type SP = Promise<{ [k: string]: string | string[] | undefined }>;

export default function AccountPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="flex mx-auto w-full max-w-3xl *:max-w-prose flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Your account</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Delete searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Delete({ searchParams }: { searchParams: SP }) {
  await connection();
  const profile = await requireProfileOrSuspended();
  const sp = await searchParams;
  return (
    <>
      <Notice msg={typeof sp.msg === "string" ? sp.msg : undefined} />
      {profile.accountStatus === "suspended" && (
        <p role="status" className="rounded-md border p-3 text-sm">
          Your account is suspended, so most of the site is closed to you. You can still delete your account here.
        </p>
      )}
      <section aria-labelledby="delete" className="flex flex-col gap-3 rounded-lg border border-destructive/40 bg-card p-5">
        <h2 id="delete" className="text-lg font-semibold">Delete my account</h2>
        <p>This cannot be undone. When you delete your account:</p>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>Your profile, profile photo, links and Going / Not going choices are removed.</li>
          <li>Your recaps and recap photos are removed, along with any reports you filed.</li>
          <li>Events you shared stay on the site without your name. Events still waiting for review are withdrawn.</li>
          <li>You are signed out, and you would need to start again with a new profile to come back.</li>
          <li>Copies may remain in our backups until they are replaced (see the <Link href="/privacy" className="underline">privacy notice</Link>).</li>
        </ul>
        <form action={deleteAccountAction} className="flex flex-col gap-2">
          <label htmlFor="confirm" className="text-sm">
            Type your username, <strong>{profile.username}</strong>, to confirm
          </label>
          <Input id="confirm" name="confirm" autoComplete="off" autoCapitalize="none" spellCheck={false} required className="max-w-xs" />
          <div>
            <Button type="submit" variant="destructive">Delete my account</Button>
          </div>
        </form>
      </section>
    </>
  );
}
