import Link from "next/link";
import { signOut } from "@/app/sign-in/actions";
import { Avatar } from "@/components/site/avatar";
import { DetailsMenu } from "@/components/site/details-menu";
import { hasRole } from "@/lib/auth/roles";
import type { Profile } from "@/lib/auth/session";

const ROLE_LABEL = { member: "Member", moderator: "Moderator", admin: "Administrator" } as const;
const item = "block rounded px-3 py-2 text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring";

/** Account menu from the design: avatar, name, role, chevron. Native <details>, so it works without JavaScript. */
export function UserMenu({ profile, reviews, jobs }: { profile: Profile; reviews: number; jobs: number }) {
  const moderator = hasRole(profile, "moderator");
  return (
    <DetailsMenu
      className="group relative"
      summary={
        <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-md border border-soft/60 px-2 py-1.5 sm:gap-2 sm:px-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <Avatar person={profile} size={36} />
        <span className="hidden min-w-0 flex-col text-left leading-tight sm:flex">
          <span className="max-w-[10rem] truncate text-sm font-semibold">{profile.displayName}</span>
          <span className="text-xs text-soft">{ROLE_LABEL[profile.role]}</span>
        </span>
        <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5 shrink-0 transition-transform group-open:rotate-180" fill="currentColor">
          <path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4Z" />
        </svg>
        <span className="sr-only">Account menu</span>
        </summary>
      }
    >
      <div className="absolute right-0 z-20 mt-2 w-56 rounded-md border border-soft/40 bg-popover p-1 shadow-lg">
        <Link href="/my-events" className={item}>My events</Link>
        <Link href="/settings/profile" className={item}>Profile</Link>
        {hasRole(profile, "admin") && <Link href="/moderation/members" className={item}>Members</Link>}
        {moderator && (
          <>
            <Link href="/moderation" className={item}>
              Review{reviews > 0 && <><span aria-hidden="true"> ({reviews})</span><span className="sr-only">, {reviews} waiting</span></>}
            </Link>
            <Link href="/moderation/share-queue" className={item}>
              Share queue{jobs > 0 && <><span aria-hidden="true"> ({jobs})</span><span className="sr-only">, {jobs} waiting</span></>}
            </Link>
          </>
        )}
        <form action={signOut} className="mt-1 border-t border-soft/20 pt-1">
          <button type="submit" className={`${item} w-full text-left`}>Sign out</button>
        </form>
      </div>
    </DetailsMenu>
  );
}
