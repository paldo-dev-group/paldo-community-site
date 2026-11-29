import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/app/sign-in/actions";
import { hasRole } from "@/lib/auth/roles";
import { getCurrentProfile } from "@/lib/auth/session";
import { pendingJobCount, pendingReviewCount } from "@/lib/events/queries";

const link = "rounded px-2 py-1 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring";

export function SiteHeader() {
  return (
    <header className="border-b">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <Link href="/" className="mr-2 text-base font-bold">Paldo Devs</Link>
        <nav aria-label="Main" className="flex flex-1 flex-wrap items-center gap-1">
          <Link href="/events" className={link}>Events</Link>
          <Suspense fallback={null}>
            <AuthNav />
          </Suspense>
        </nav>
      </div>
    </header>
  );
}

async function AuthNav() {
  const profile = await getCurrentProfile();
  if (!profile) {
    return (
      <span className="ml-auto flex items-center gap-1">
        <Link href="/sign-in" className={link}>Sign in</Link>
      </span>
    );
  }
  const moderator = hasRole(profile, "moderator");
  const [reviews, jobs] = moderator ? await Promise.all([pendingReviewCount(), pendingJobCount()]) : [0, 0];
  return (
    <>
      <Link href="/share" className={link}>Share an event</Link>
      <Link href="/my-events" className={link}>My events</Link>
      <Link href="/settings/profile" className={link}>Profile</Link>
      {hasRole(profile, "admin") && <Link href="/moderation/members" className={link}>Members</Link>}
      {moderator && (
        <>
          <Link href="/moderation" className={link}>
            Review{reviews > 0 && <span aria-label={`${reviews} waiting`}> ({reviews})</span>}
          </Link>
          <Link href="/moderation/share-queue" className={link}>
            Share queue{jobs > 0 && <span aria-label={`${jobs} waiting`}> ({jobs})</span>}
          </Link>
        </>
      )}
      <form action={signOut} className="ml-auto flex items-center gap-2">
        <span className="hidden text-sm text-muted-foreground sm:inline">{profile.displayName}</span>
        <Button type="submit" variant="outline" size="sm">Sign out</Button>
      </form>
    </>
  );
}
