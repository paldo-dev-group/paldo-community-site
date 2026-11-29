import { db } from "@/lib/db/client";
import { profiles } from "@/lib/db/schema";
import { pgConstraint, pgErrorCode } from "@/lib/db/errors";

export type CreateProfileResult =
  | { ok: true }
  | { ok: false; error: "username_taken" | "profile_exists" };

type CreateProfileInput = {
  userId: string;
  username: string;
  displayName: string;
  oauthAvatarUrl: string | null;
};



/**
 * Creates the member profile for a signed-in auth user. Callers must have
 * already verified the user and validated the input with onboardingSchema.
 * New profiles are always role=member; roles are changed only by admins.
 */
export async function createProfile(input: CreateProfileInput): Promise<CreateProfileResult> {
  try {
    await db.insert(profiles).values({
      id: input.userId,
      username: input.username,
      displayName: input.displayName,
      oauthAvatarUrl: input.oauthAvatarUrl,
      guidelinesAcceptedAt: new Date(),
    });
    return { ok: true };
  } catch (err) {
    if (pgErrorCode(err) === "23505") {
      return pgConstraint(err) === "profiles_username_key"
        ? { ok: false, error: "username_taken" }
        : { ok: false, error: "profile_exists" };
    }
    throw err;
  }
}

/** Accepts only HTTPS avatar URLs from the OAuth provider; anything else is dropped. */
export function sanitizeAvatarUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}
