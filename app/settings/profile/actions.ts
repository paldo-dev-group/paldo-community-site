"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireProfile } from "@/lib/auth/session";
import { MAX_AVATAR_BYTES } from "@/lib/media/avatar";
import { addSocialLink, moveSocialLink, removeAvatar, removeSocialLink, setAvatar, updateProfileDetails } from "@/lib/profiles/service";
import { parseProfileEdit } from "@/lib/validation/profile";

const BACK = "/settings/profile";
const id = z.uuid();

export type ProfileFormState = { errors?: Partial<Record<string, string[]>>; message?: string; saved?: boolean };

function refresh(username: string) {
  revalidatePath(BACK);
  revalidatePath(`/members/${username}`);
}

// Every action re-checks the signed-in member itself; nothing here trusts a client-sent user id.

export async function saveProfileAction(_prev: ProfileFormState, fd: FormData): Promise<ProfileFormState> {
  const profile = await requireProfile();
  const parsed = parseProfileEdit({
    displayName: fd.get("displayName"), headline: fd.get("headline"), bio: fd.get("bio"), location: fd.get("location"),
    skills: fd.get("skills"), openTo: fd.getAll("openTo"), visibility: fd.get("visibility"),
    profession: fd.get("profession"), listedInDirectory: fd.get("listedInDirectory"),
  });
  if (!parsed.ok) return { errors: parsed.errors };
  const r = await updateProfileDetails(profile, parsed.data);
  if (!r.ok) return { message: r.error === "rate_limited" ? "You're saving a lot. Please wait a few minutes and try again." : "Your account can't be edited right now." };
  refresh(profile.username);
  return { saved: true };
}

const AVATAR_ERRORS: Record<string, string> = {
  too_large: "avatar_too_large", empty: "avatar_empty", bad_type: "avatar_bad_type", too_small: "avatar_too_small",
  unreadable: "avatar_unreadable", forbidden: "forbidden", storage_failed: "avatar_storage", rate_limited: "rate_limited",
};

export async function uploadAvatarAction(fd: FormData): Promise<void> {
  const profile = await requireProfile();
  const file = fd.get("avatar");
  if (!(file instanceof File) || file.size === 0) redirect(`${BACK}?msg=error:avatar_empty`);
  if (file.size > MAX_AVATAR_BYTES) redirect(`${BACK}?msg=error:avatar_too_large`);
  const r = await setAvatar(profile, Buffer.from(await file.arrayBuffer()));
  if (!r.ok) redirect(`${BACK}?msg=error:${AVATAR_ERRORS[r.error] ?? "avatar_unreadable"}`);
  refresh(profile.username);
  redirect(`${BACK}?msg=avatar_saved`);
}

export async function removeAvatarAction(): Promise<void> {
  const profile = await requireProfile();
  await removeAvatar(profile);
  refresh(profile.username);
  redirect(`${BACK}?msg=avatar_removed`);
}

export async function addLinkAction(_prev: ProfileFormState, fd: FormData): Promise<ProfileFormState> {
  const profile = await requireProfile();
  const url = fd.get("url");
  const r = await addSocialLink(profile, typeof url === "string" ? url : "");
  if (!r.ok) {
    const message = r.error === "limit" ? "You can add up to 10 links."
      : r.error === "duplicate" ? "You already added that link."
      : r.error === "invalid" ? (r.message ?? "That link isn't valid.")
      : r.error === "rate_limited" ? "You're changing links a lot. Please wait a few minutes." : "Couldn't add that link.";
    return { errors: { url: [message] } };
  }
  refresh(profile.username);
  return { saved: true };
}

export async function removeLinkAction(fd: FormData): Promise<void> {
  const profile = await requireProfile();
  const linkId = id.safeParse(fd.get("linkId"));
  if (linkId.success) await removeSocialLink(profile, linkId.data);
  refresh(profile.username);
  redirect(`${BACK}?msg=link_removed`);
}

export async function moveLinkAction(fd: FormData): Promise<void> {
  const profile = await requireProfile();
  const linkId = id.safeParse(fd.get("linkId"));
  const dir = fd.get("direction") === "up" ? "up" : "down";
  if (linkId.success) await moveSocialLink(profile, linkId.data, dir);
  refresh(profile.username);
  redirect(BACK);
}
