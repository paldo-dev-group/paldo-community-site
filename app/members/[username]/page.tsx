import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { Avatar } from "@/components/site/avatar";
import { SocialIcon } from "@/components/site/social-icon";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentProfile } from "@/lib/auth/session";
import { shortDate } from "@/lib/events/present";
import { getActiveProfileByUsername, getProfileSocialLinks, listSharedEvents, listUpcomingGoing } from "@/lib/profiles/queries";
import { PLATFORM_LABEL, SOCIAL_LINK_REL } from "@/lib/profiles/social";
import { listMemberRecaps } from "@/lib/recaps/queries";
import { OPEN_TO_LABEL } from "@/lib/validation/profile";

export const metadata = { title: "Member" };

type Props = { params: Promise<{ username: string }> };

/** Shows where a link really goes, so a friendly label can't hide the destination. */
function linkTarget(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export default function MemberPage({ params }: Props) {
  return (
    <main className="mx-auto w-full max-w-3xl">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Member params={params} />
      </Suspense>
    </main>
  );
}

function SignInPrompt({ username }: { username: string }) {
  return (
    <div className="rounded-lg border p-6 text-center">
      <h1 className="text-lg font-semibold">Member profiles are for signed-in members</h1>
      <p className="mt-1 text-sm text-muted-foreground">Sign in to view this profile.</p>
      <Link href={`/sign-in?next=${encodeURIComponent(`/members/${username}`)}`} className={`${buttonVariants()} mt-4`}>Sign in</Link>
    </div>
  );
}

async function Member({ params }: Props) {
  await connection();
  const { username: raw } = await params;
  const username = raw.toLowerCase().slice(0, 30);
  const [viewer, profile] = await Promise.all([getCurrentProfile(), getActiveProfileByUsername(username)]);

  // Guests get the same prompt whether or not the username exists, so profiles can't be probed.
  if (!viewer && (!profile || profile.visibility !== "public")) return <SignInPrompt username={username} />;
  if (!profile) notFound();

  // Recap text and attendance are for signed-in members only, even on a public profile.
  const [links, shared, going, recaps] = await Promise.all([
    getProfileSocialLinks(profile.id),
    listSharedEvents(profile.id),
    viewer ? listUpcomingGoing(profile.id, new Date()) : Promise.resolve([]),
    viewer ? listMemberRecaps(profile.id) : Promise.resolve([]),
  ]);
  const own = viewer?.id === profile.id;

  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center gap-4">
        <Avatar person={profile} size={96} large />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold tracking-tight">{profile.displayName}</h1>
          <p className="text-sm text-muted-foreground">@{profile.username}{profile.location ? ` · ${profile.location}` : ""}</p>
          {profile.headline && <p className="mt-1">{profile.headline}</p>}
        </div>
        {own && <Link href="/settings/profile" className={buttonVariants({ variant: "outline", size: "sm" })}>Edit profile</Link>}
      </header>

      {profile.bio && <p className="whitespace-pre-line">{profile.bio}</p>}

      {profile.skills.length > 0 && (
        <section aria-label="Skills"><ul className="flex flex-wrap gap-2">{profile.skills.map((s) => <li key={s}><Badge variant="secondary">{s}</Badge></li>)}</ul></section>
      )}
      {profile.openTo.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Open to: {profile.openTo.map((o) => OPEN_TO_LABEL[o as keyof typeof OPEN_TO_LABEL] ?? o).join(", ")}
        </p>
      )}

      {links.length > 0 && (
        <section aria-labelledby="links">
          <h2 id="links" className="sr-only">Links</h2>
          <ul className="flex flex-wrap gap-2">
            {links.map((l) => (
              <li key={l.id}>
                <a href={l.url} rel={SOCIAL_LINK_REL} target="_blank" className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm hover:bg-muted">
                  <SocialIcon platform={l.platform} />
                  {PLATFORM_LABEL[l.platform]}
                  <span className="text-muted-foreground">{linkTarget(l.url)}</span>
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {going.length > 0 && (
        <section aria-labelledby="going" className="flex flex-col gap-2">
          <h2 id="going" className="text-lg font-semibold">Going to</h2>
          <ul className="flex flex-col gap-1">
            {going.map((e) => (
              <li key={e.id}><Link href={`/events/${e.slug}`} className="hover:underline">{e.title}</Link> <span className="text-sm text-muted-foreground">· {shortDate(e.startsAt, e.timezone)}</span></li>
            ))}
          </ul>
        </section>
      )}

      {recaps.length > 0 && (
        <section aria-labelledby="recaps" className="flex flex-col gap-2">
          <h2 id="recaps" className="text-lg font-semibold">Recaps</h2>
          <ul className="flex flex-col gap-2">
            {recaps.map((r) => (
              <li key={r.id}>
                <Link href={`/events/${r.slug}#recaps`} className="hover:underline">{r.title}</Link>
                {r.bodyMd && <p className="line-clamp-2 break-words text-sm text-muted-foreground">{r.bodyMd}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {shared.length > 0 && (
        <section aria-labelledby="shared" className="flex flex-col gap-2">
          <h2 id="shared" className="text-lg font-semibold">Shared events</h2>
          <ul className="flex flex-col gap-1">
            {shared.map((e) => (
              <li key={e.id}><Link href={`/events/${e.slug}`} className="hover:underline">{e.title}</Link> <span className="text-sm text-muted-foreground">· {shortDate(e.startsAt, e.timezone)}{e.status === "cancelled" ? " · cancelled" : ""}</span></li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
