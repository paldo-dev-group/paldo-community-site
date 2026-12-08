import Link from "next/link";
import { Suspense } from "react";
import { UserMenu } from "@/components/site/user-menu";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";
import { hasRole } from "@/lib/auth/roles";
import { getCurrentProfile } from "@/lib/auth/session";
import { pendingJobCount, pendingReviewCount } from "@/lib/events/queries";

const link = "rounded px-1 py-1 text-sm sm:px-2 sm:text-base hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-soft/10 bg-[#0a0b18]/90 backdrop-blur supports-[backdrop-filter]:bg-[#0a0b18]/80">
      <div className="mx-auto grid w-full max-w-[1440px] grid-cols-[auto_1fr_auto] items-center gap-x-2 px-4 py-3 sm:gap-x-4 md:grid-cols-[1fr_auto_1fr] md:px-16">
        <Link href="/" aria-label="PDG, Paldo Developers Group home" className="justify-self-start font-logo text-2xl leading-none text-brand sm:text-4xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:text-5xl">
          PDG
        </Link>
        <nav aria-label="Main" className="flex items-center justify-center whitespace-nowrap">
          <Link href="/events" className={link}>Events</Link>
          <Link href="/members" className={link}>Paldo Gang</Link>
        </nav>
        <div className="justify-self-end">
          <Suspense fallback={null}>
            <AuthNav />
          </Suspense>
        </div>
      </div>
    </header>
  );
}

async function AuthNav() {
  const profile = await getCurrentProfile();
  if (!profile) {
    return (
      <div className="flex items-center gap-2 sm:gap-3">
        <Link href="/sign-in" className={cn(buttonVariants(), "px-2.5 sm:px-5")}>Sign in</Link>
        <Link href="/sign-in" className={cn(buttonVariants({ variant: "outline" }), "px-2.5 sm:px-5")}>
          <span className="sm:hidden">Join</span>
          <span className="hidden sm:inline">Join the community</span>
        </Link>
      </div>
    );
  }
  const moderator = hasRole(profile, "moderator");
  const [reviews, jobs] = moderator ? await Promise.all([pendingReviewCount(), pendingJobCount()]) : [0, 0];
  return (
    <div className="flex items-center gap-2 sm:gap-3">
      <Link href="/share" className={cn(buttonVariants(), "px-2.5 sm:px-5")}>+ Event</Link>
      <UserMenu profile={profile} reviews={reviews} jobs={jobs} />
    </div>
  );
}
