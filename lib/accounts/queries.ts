import { and, desc, ilike, ne, or, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { profiles } from "@/lib/db/schema";
import type { Profile } from "@/lib/auth/session";

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export type MemberRow = {
  id: string; username: string; displayName: string;
  role: "member" | "moderator" | "admin"; accountStatus: "active" | "suspended" | "deleted"; createdAt: Date;
};

/** Admin-only member lookup. Suspended accounts sort first; deleted placeholders are never listed. */
export async function searchMembers(actor: Profile, q: string): Promise<MemberRow[]> {
  if (actor.accountStatus !== "active" || actor.role !== "admin") return [];
  const term = q.trim().slice(0, 40);
  return db
    .select({
      id: profiles.id, username: profiles.username, displayName: profiles.displayName,
      role: profiles.role, accountStatus: profiles.accountStatus, createdAt: profiles.createdAt,
    })
    .from(profiles)
    .where(and(
      ne(profiles.accountStatus, "deleted"),
      term ? or(ilike(profiles.username, `%${escapeLike(term)}%`), ilike(profiles.displayName, `%${escapeLike(term)}%`)) : undefined,
    ))
    .orderBy(sql`(${profiles.accountStatus} = 'suspended') desc`, desc(profiles.createdAt))
    .limit(25);
}
