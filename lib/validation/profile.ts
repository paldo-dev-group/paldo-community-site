import { z } from "zod";

export const RESERVED_USERNAMES = new Set([
  "admin", "administrator", "moderator", "mod", "support", "help", "root", "system",
  "paldo", "api", "auth", "sign-in", "sign-out", "onboarding", "events", "event",
  "members", "member", "profile", "settings", "share", "my-events", "moderation",
  "about", "privacy", "guidelines", "calendar", "new", "null", "undefined",
]);

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9-]{3,30}$/, "Use 3–30 lowercase letters, numbers, or hyphens.")
  .refine((v) => !v.startsWith("-") && !v.endsWith("-"), "Can't start or end with a hyphen.")
  .refine((v) => !RESERVED_USERNAMES.has(v), "That username is reserved.");

export const onboardingSchema = z.object({
  displayName: z.string().trim().min(1, "Enter your name.").max(60, "Max 60 characters."),
  username: usernameSchema,
  acceptGuidelines: z.literal("on", { error: "Please accept the community guidelines." }),
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;

/** Turns an OAuth handle or email local-part into a valid username suggestion. */
export function suggestUsername(raw: string | undefined | null): string {
  const base = (raw ?? "")
    .toLowerCase()
    .replace(/@.*$/, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);
  return base.length >= 3 ? base : "";
}
