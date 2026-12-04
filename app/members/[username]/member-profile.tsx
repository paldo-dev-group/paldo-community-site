import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/site/avatar";
import { SocialIcon } from "@/components/site/social-icon";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentProfile } from "@/lib/auth/session";
import { shortDate } from "@/lib/events/present";
import {
  getActiveProfileByUsername, getMemberCounts, getProfileSocialLinks, listSharedEvents, listUpcomingGoing,
} from "@/lib/profiles/queries";
import { PLATFORM_LABEL, SOCIAL_LINK_REL } from "@/lib/profiles/social";
import { listMemberRecaps } from "@/lib/recaps/queries";
import { OPEN_TO_LABEL, PROFESSION_LABEL } from "@/lib/validation/profile";

/** Shows where a link really goes, so a friendly label can't hide the destination. */
function linkTarget(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function SignInPrompt({ username, headingLevel }: { username: string; headingLevel: 1 | 2 }) {
  const H = headingLevel === 1 ? "h1" : "h2";
  return (
    <div className="rounded-lg border p-6 text-center">
      <H className="text-lg font-semibold">Member profiles are for signed-in members</H>
      <p className="mt-1 text-sm text-muted-foreground">Sign in to view this profile.</p>
      <a href={`/sign-in?next=${encodeURIComponent(`/members/${username}`)}`} className={`${buttonVariants()} mt-4`}>Sign in</a>
    </div>
  );
}

/**
 * The member profile, shared by the full page (headingLevel 1) and the member drawer (2). Call inside <Suspense>
 * after `connection()`. Privacy: guests see a prompt unless the profile is public, and the same prompt for unknown
 * names (no probing). Going, recaps and their counts are for signed-in viewers only.
 */
export async function MemberProfile({ username: raw, headingLevel }: { username: string; headingLevel: 1 | 2 }) {
  const username = raw.toLowerCase().slice(0, 30);
  const [viewer, profile] = await Promise.all([getCurrentProfile(), getActiveProfileByUsername(username)]);

  if (!viewer && (!profile || profile.visibility !== "public")) return <SignInPrompt username={username} headingLevel={headingLevel} />;
  if (!profile) {
    if (headingLevel === 1) notFound();
    return <p>Member not found.</p>;
  }

  const now = new Date();
  const [links, shared, going, recaps, counts] = await Promise.all([
    getProfileSocialLinks(profile.id),
    listSharedEvents(profile.id),
    viewer ? listUpcomingGoing(profile.id, now) : Promise.resolve([]),
    viewer ? listMemberRecaps(profile.id) : Promise.resolve([]),
    getMemberCounts(profile.id, now, { signedIn: Boolean(viewer) }),
  ]);
  const own = viewer?.id === profile.id;
  const H = headingLevel === 1 ? "h1" : "h2";
  const Sub = headingLevel === 1 ? "h2" : "h3";
  const all: [string, number | null][] = [["Shared", counts.shared], ["Going", counts.going], ["Recaps", counts.recaps]];
  const stats = all.filter((s): s is [string, number] => s[1] !== null);
  const sub = "text-sm font-semibold text-soft";

  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-col items-center gap-2 text-center">
        <Avatar person={profile} size={200} large square />
        <H className="mt-2 text-2xl font-semibold text-highlight">{profile.displayName}</H>
        {profile.profession && <p className="text-soft italic">{PROFESSION_LABEL[profile.profession]}</p>}
        {profile.headline && <p>{profile.headline}</p>}
        <p className="text-sm text-muted-foreground">@{profile.username}{profile.location ? ` · ${profile.location}` : ""}</p>
        <ul aria-label="Activity" className="mt-2 flex gap-10">
          {stats.map(([label, n]) => (
            <li key={label} className="flex flex-col items-center">
              <span className="text-2xl font-semibold">{n}</span>
              <span className="text-sm text-muted-foreground">{label}</span>
            </li>
          ))}
        </ul>
        {own && <Link href="/settings/profile" className={`${buttonVariants({ variant: "outline", size: "sm" })} mt-2`}>Edit profile</Link>}
      </header>

      {profile.bio && (
        <section className="flex flex-col gap-1">
          <Sub className={sub}>About me</Sub>
          <p className="whitespace-pre-line">{profile.bio}</p>
        </section>
      )}

      {links.length > 0 && (
        <section className="flex flex-col gap-2">
          <Sub className={sub}>Let&apos;s connect</Sub>
          <ul className="flex flex-wrap gap-2">
            {links.map((l) => {
              const host = linkTarget(l.url);
              return (
                <li key={l.id}>
                  <a href={l.url} rel={SOCIAL_LINK_REL} target="_blank" title={`${PLATFORM_LABEL[l.platform]}, ${host}`}
                    className="inline-flex items-center gap-1.5 rounded-lg p-1.5 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
                    <SocialIcon platform={l.platform} className="size-6" />
                    {/* The destination host is always visible, so an icon can't hide where a link goes. */}
                    <span className="sr-only">{PLATFORM_LABEL[l.platform]}, </span>
                    <span className="text-muted-foreground">{host}</span>
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {(profile.skills.length > 0 || profile.openTo.length > 0) && (
        <section className="flex flex-col gap-2">
          <Sub className={sub}>Skills</Sub>
          {profile.skills.length > 0 && (
            <ul className="flex flex-wrap gap-2">{profile.skills.map((s) => <li key={s}><Badge variant="secondary">{s}</Badge></li>)}</ul>
          )}
          {profile.openTo.length > 0 && (
            <p className="text-sm text-muted-foreground">
              Open to: {profile.openTo.map((o) => OPEN_TO_LABEL[o as keyof typeof OPEN_TO_LABEL] ?? o).join(", ")}
            </p>
          )}
        </section>
      )}

      {going.length > 0 && (
        <section className="flex flex-col gap-2">
          <Sub className={sub}>Going to</Sub>
          <ul className="flex flex-col gap-1">
            {going.map((e) => (
              <li key={e.id}><a href={`/events/${e.slug}`} className="hover:underline">{e.title}</a> <span className="text-sm text-muted-foreground">· {shortDate(e.startsAt, e.timezone)}</span></li>
            ))}
          </ul>
        </section>
      )}

      {recaps.length > 0 && (
        <section className="flex flex-col gap-2">
          <Sub className={sub}>Recaps</Sub>
          <ul className="flex flex-col gap-2">
            {recaps.map((r) => (
              <li key={r.id}>
                <a href={`/events/${r.slug}#recaps`} className="hover:underline">{r.title}</a>
                {r.bodyMd && <p className="line-clamp-2 break-words text-sm text-muted-foreground">{r.bodyMd}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {shared.length > 0 && (
        <section className="flex flex-col gap-2">
          <Sub className={sub}>Shared events</Sub>
          <ul className="flex flex-col gap-1">
            {shared.map((e) => (
              <li key={e.id}><a href={`/events/${e.slug}`} className="hover:underline">{e.title}</a> <span className="text-sm text-muted-foreground">· {shortDate(e.startsAt, e.timezone)}{e.status === "cancelled" ? " · cancelled" : ""}</span></li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
