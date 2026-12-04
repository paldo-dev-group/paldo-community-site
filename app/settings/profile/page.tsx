import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { Avatar } from "@/components/site/avatar";
import { Notice } from "@/components/site/notice";
import { SocialIcon } from "@/components/site/social-icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requireProfile } from "@/lib/auth/session";
import { MAX_SOCIAL_LINKS, PLATFORM_LABEL } from "@/lib/profiles/social";
import { getProfileSocialLinks } from "@/lib/profiles/queries";
import { removeAvatarAction, removeLinkAction, moveLinkAction, uploadAvatarAction } from "./actions";
import { AddLinkForm, ProfileForm } from "./profile-form";

export const metadata = { title: "Edit profile" };

type SP = Promise<{ [k: string]: string | string[] | undefined }>;

export default function ProfileSettingsPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-3xl flex flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Edit profile</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Settings searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Settings({ searchParams }: { searchParams: SP }) {
  await connection();
  const profile = await requireProfile();
  const sp = await searchParams;
  const links = await getProfileSocialLinks(profile.id);

  return (
    <>
      <Notice msg={typeof sp.msg === "string" ? sp.msg : undefined} />
      <p className="text-sm">
        <Link href={`/members/${profile.username}`} className="underline">View your profile</Link>
        <span className="text-muted-foreground"> · @{profile.username} · </span>
        <Link href="/settings/account" className="underline">Account and deletion</Link>
      </p>

      <section aria-labelledby="photo" className="flex flex-col gap-3 rounded-lg border border-soft/25 bg-card p-5">
        <h2 id="photo" className="text-lg font-semibold text-soft">Profile photo</h2>
        <div className="flex items-center gap-4">
          <Avatar person={profile} size={96} large />
          <form action={uploadAvatarAction} className="flex flex-col gap-2">
            <Label htmlFor="avatar">Upload a photo</Label>
            <Input id="avatar" name="avatar" type="file" accept="image/jpeg,image/png,image/webp" required aria-describedby="avatar-hint" />
            <p id="avatar-hint" className="text-sm text-muted-foreground">JPEG, PNG or WebP, up to 5 MB. It&apos;s cropped to a square and location data is removed.</p>
            <Button type="submit" variant="secondary" className="self-start">Upload</Button>
          </form>
        </div>
        {profile.avatarPath && (
          <form action={removeAvatarAction}><Button type="submit" variant="outline" size="sm">Remove my photo</Button></form>
        )}
      </section>

      <section aria-labelledby="details" className="flex flex-col gap-3 rounded-lg border border-soft/25 bg-card p-5">
        <h2 id="details" className="text-lg font-semibold text-soft">About you</h2>
        <ProfileForm initial={{
          displayName: profile.displayName, headline: profile.headline ?? "", bio: profile.bio ?? "", location: profile.location ?? "",
          skills: profile.skills.join(", "), openTo: profile.openTo, visibility: profile.visibility,
          profession: profile.profession ?? "", listedInDirectory: profile.listedInDirectory,
        }} />
      </section>

      <section aria-labelledby="links" className="flex flex-col gap-3 rounded-lg border border-soft/25 bg-card p-5">
        <h2 id="links" className="text-lg font-semibold text-soft">Links ({links.length}/{MAX_SOCIAL_LINKS})</h2>
        {links.length > 0 && (
          <ul className="flex flex-col gap-2">
            {links.map((l, i) => (
              <li key={l.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
                <SocialIcon platform={l.platform} />
                <span className="text-sm font-medium">{PLATFORM_LABEL[l.platform]}</span>
                <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{l.url.replace(/^https:\/\//, "")}</span>
                <form action={moveLinkAction} className="flex gap-1">
                  <input type="hidden" name="linkId" value={l.id} />
                  <Button type="submit" name="direction" value="up" variant="ghost" size="sm" disabled={i === 0} aria-label={`Move ${PLATFORM_LABEL[l.platform]} link up`}>↑</Button>
                  <Button type="submit" name="direction" value="down" variant="ghost" size="sm" disabled={i === links.length - 1} aria-label={`Move ${PLATFORM_LABEL[l.platform]} link down`}>↓</Button>
                </form>
                <form action={removeLinkAction}>
                  <input type="hidden" name="linkId" value={l.id} />
                  <Button type="submit" variant="ghost" size="sm" aria-label={`Remove ${PLATFORM_LABEL[l.platform]} link`}>Remove</Button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <AddLinkForm disabled={links.length >= MAX_SOCIAL_LINKS} />
      </section>
    </>
  );
}
