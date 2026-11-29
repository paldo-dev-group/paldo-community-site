"use server";

import { redirect } from "next/navigation";
import { getAuthUser } from "@/lib/auth/session";
import { safeNextPath } from "@/lib/auth/safe-redirect";
import { createProfile, sanitizeAvatarUrl } from "@/lib/profiles/create-profile";
import { onboardingSchema } from "@/lib/validation/profile";

export type OnboardingState = {
  errors?: { displayName?: string[]; username?: string[]; acceptGuidelines?: string[]; form?: string[] };
  values?: { displayName: string; username: string };
};

export async function completeOnboarding(
  _prev: OnboardingState,
  formData: FormData,
): Promise<OnboardingState> {
  const user = await getAuthUser();
  if (!user) redirect("/sign-in");

  const raw = {
    displayName: String(formData.get("displayName") ?? ""),
    username: String(formData.get("username") ?? ""),
    acceptGuidelines: formData.get("acceptGuidelines") ?? undefined,
  };
  const values = { displayName: raw.displayName, username: raw.username };

  const parsed = onboardingSchema.safeParse(raw);
  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors, values };
  }

  const meta = user.user_metadata ?? {};
  const result = await createProfile({
    userId: user.id,
    username: parsed.data.username,
    displayName: parsed.data.displayName,
    oauthAvatarUrl: sanitizeAvatarUrl(meta.avatar_url ?? meta.picture),
  });

  if (!result.ok) {
    if (result.error === "username_taken") {
      return { errors: { username: ["That username is taken."] }, values };
    }
    // Profile already exists (e.g. double submit): continue as normal.
  }

  redirect(safeNextPath(formData.get("next"), "/"));
}
