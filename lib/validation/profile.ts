import { z } from "zod";
import { cleanText } from "@/lib/validation/event";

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
  .refine((v) => !RESERVED_USERNAMES.has(v), "That username is reserved.")
  .refine((v) => !v.startsWith("deleted-"), "That username is reserved."); // placeholders of deleted accounts use this prefix

const isReservedName = (v: string) => v.trim().toLowerCase() === "deleted member"; // the placeholder name of deleted accounts

export const onboardingSchema = z.object({
  displayName: z.string().transform((v) => cleanText(v)).pipe(z.string().min(1, "Enter your name.").max(60, "Max 60 characters.").refine((v) => !isReservedName(v), "Please choose a different name.")),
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

// ---------------------------------------------------------------- profile editing

export const OPEN_TO_OPTIONS = ["collaboration", "mentoring", "being_mentored", "job_opportunities"] as const;
export const OPEN_TO_LABEL: Record<(typeof OPEN_TO_OPTIONS)[number], string> = {
  collaboration: "Collaboration",
  mentoring: "Mentoring others",
  being_mentored: "Being mentored",
  job_opportunities: "Job opportunities",
};
export const MAX_SKILLS = 10;

/** The member's role for the Paldo Gang directory pills (not their permission role). */
export const PROFESSION_OPTIONS = ["developer", "designer", "data_engineer", "cybersecurity", "devops", "cloud_engineer", "other"] as const;
export type Profession = (typeof PROFESSION_OPTIONS)[number];
export const PROFESSION_LABEL: Record<Profession, string> = {
  developer: "Developer",
  designer: "Designer",
  data_engineer: "Data Engineer",
  cybersecurity: "Cybersecurity",
  devops: "DevOps",
  cloud_engineer: "Cloud Engineer",
  other: "Other",
};

export type ProfileEditInput = {
  displayName: string;
  headline: string | null;
  bio: string | null;
  location: string | null;
  skills: string[];
  openTo: (typeof OPEN_TO_OPTIONS)[number][];
  visibility: "members" | "public";
  profession: Profession | null;
  listedInDirectory: boolean;
};
export type ProfileEditErrors = Partial<Record<keyof ProfileEditInput | "form", string[]>>;
export type ProfileEditResult = { ok: true; data: ProfileEditInput } | { ok: false; errors: ProfileEditErrors };

/** Splits "a, b,  c" into clean, de-duplicated (case-insensitive) tags. */
export function parseSkills(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,\n]/)) {
    const t = cleanText(part);
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
  }
  return out;
}

type RawProfile = {
  displayName?: unknown; headline?: unknown; bio?: unknown; location?: unknown;
  skills?: unknown; openTo?: unknown; visibility?: unknown; profession?: unknown; listedInDirectory?: unknown;
};

export function parseProfileEdit(raw: RawProfile): ProfileEditResult {
  const errors: ProfileEditErrors = {};
  const add = (k: keyof ProfileEditErrors, m: string) => (errors[k] = [...(errors[k] ?? []), m]);
  const str = (v: unknown) => (typeof v === "string" ? v : "");

  const displayName = cleanText(str(raw.displayName));
  if (!displayName) add("displayName", "Enter your name.");
  else if (displayName.length > 60) add("displayName", "Max 60 characters.");
  else if (isReservedName(displayName)) add("displayName", "Please choose a different name.");

  const optional = (v: unknown, max: number, field: keyof ProfileEditInput, multiline = false) => {
    const t = cleanText(str(v), multiline);
    if (t.length > max) add(field, `Max ${max} characters.`);
    return t || null;
  };
  const headline = optional(raw.headline, 100, "headline");
  const bio = optional(raw.bio, 500, "bio", true);
  const location = optional(raw.location, 60, "location");

  const skills = parseSkills(str(raw.skills));
  if (skills.length > MAX_SKILLS) add("skills", `Up to ${MAX_SKILLS} skills.`);
  if (skills.some((s) => s.length > 30)) add("skills", "Each skill can be up to 30 characters.");

  const openTo = (Array.isArray(raw.openTo) ? raw.openTo : []).filter(
    (v): v is (typeof OPEN_TO_OPTIONS)[number] => (OPEN_TO_OPTIONS as readonly unknown[]).includes(v),
  );
  const visibility = raw.visibility === "public" ? "public" : "members";
  const profession = (PROFESSION_OPTIONS as readonly unknown[]).includes(raw.profession) ? (raw.profession as Profession) : null;
  const listedInDirectory = raw.listedInDirectory === "on";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, data: { displayName, headline, bio, location, skills, openTo: [...new Set(openTo)], visibility, profession, listedInDirectory } };
}
