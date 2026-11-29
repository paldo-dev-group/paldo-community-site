import { eq } from "drizzle-orm";
import type { db } from "@/lib/db/client";
import { profiles } from "@/lib/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Locks the member's profile row and says whether the account is still active. Every member-initiated write
 * calls this inside its transaction, so a request that was already in flight when the account was deleted or
 * suspended can't write to it afterwards (the deletion holds this same lock while it clears the data).
 * Lock order: event rows first, then this.
 */
export async function lockActiveProfile(tx: Tx, id: string): Promise<boolean> {
  const [row] = await tx.select({ s: profiles.accountStatus }).from(profiles).where(eq(profiles.id, id)).for("update");
  return row?.s === "active";
}

/** The per-member lock `shareEvent` takes to serialise one member's shares; deletion takes it too. */
export const shareLockKey = (memberId: string) => `share:${memberId}`;
