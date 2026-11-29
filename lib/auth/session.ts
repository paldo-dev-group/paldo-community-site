import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/lib/db/client";
import { profiles } from "@/lib/db/schema";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { hasRole, type Role } from "@/lib/auth/roles";

export type { Role };
export type Profile = typeof profiles.$inferSelect;

/**
 * Returns the authenticated Supabase user, verified with the Auth server.
 * Never trust getSession(): its user object comes from cookies.
 */
export async function getAuthUser() {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
}

export async function getProfileById(id: string): Promise<Profile | null> {
  const [row] = await db.select().from(profiles).where(eq(profiles.id, id)).limit(1);
  return row ?? null;
}

/** Signed-in user with a profile, or null. Suspended/deleted accounts return null. */
export async function getCurrentProfile(): Promise<Profile | null> {
  const user = await getAuthUser();
  if (!user) return null;
  const profile = await getProfileById(user.id);
  if (!profile || profile.accountStatus !== "active") return null;
  return profile;
}

/**
 * For pages and Server Actions that need a signed-in member.
 * Redirects to sign-in, or to onboarding if the profile isn't created yet.
 */
export async function requireProfile(): Promise<Profile> {
  const user = await getAuthUser();
  if (!user) redirect("/sign-in");
  const profile = await getProfileById(user.id);
  if (!profile) redirect("/onboarding");
  if (profile.accountStatus !== "active") redirect("/sign-in?error=account_unavailable");
  return profile;
}

/**
 * Like requireProfile, but also lets a suspended member through. Used only by account deletion, so a member
 * who is suspended can still exercise their right to leave. Deleted accounts are still turned away.
 */
export async function requireProfileOrSuspended(): Promise<Profile> {
  const user = await getAuthUser();
  if (!user) redirect("/sign-in");
  const profile = await getProfileById(user.id);
  if (!profile) redirect("/onboarding");
  if (profile.accountStatus === "deleted") redirect("/sign-in?error=account_unavailable");
  return profile;
}

/** Same as requireProfile but also enforces a minimum role. */
export async function requireRole(minimum: Role): Promise<Profile> {
  const profile = await requireProfile();
  if (!hasRole(profile, minimum)) redirect("/?error=forbidden");
  return profile;
}
