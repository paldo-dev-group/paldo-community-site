import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { cleanupTasks } from "@/lib/db/schema";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type CleanupTask =
  | { kind: "storage"; bucket: string; path: string }
  | { kind: "auth_user"; userId: string };

/** Written in the same transaction as the deletion, so the list of things to remove survives a crash. */
export async function enqueueCleanup(tx: Tx, tasks: CleanupTask[]): Promise<void> {
  if (tasks.length === 0) return;
  await tx.insert(cleanupTasks).values(tasks.map((t) =>
    t.kind === "storage"
      ? { kind: "storage", bucket: t.bucket, path: t.path }
      : { kind: "auth_user", userId: t.userId }));
}

export async function pendingCleanupCount(): Promise<number> {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(cleanupTasks);
  return n;
}

const isGone = (e: { status?: number; message?: string }) => e.status === 404 || /not.?found/i.test(e.message ?? "");

/**
 * Carries out queued removals. Safe to run any time and more than once: removing a file or account that is
 * already gone counts as done. A failure keeps the task (with a count and the error text) for the next run.
 * Returns how many tasks finished and how many are still waiting.
 */
export async function runCleanupTasks(limit = 100): Promise<{ done: number; failed: number }> {
  const batch = await db.select().from(cleanupTasks).orderBy(asc(cleanupTasks.createdAt)).limit(limit);
  const supabase = createSupabaseAdminClient();
  let done = 0;
  let failed = 0;
  for (const t of batch) {
    let error: string | null = null;
    try {
      if (t.kind === "storage") {
        const r = await supabase.storage.from(t.bucket!).remove([t.path!]);
        if (r.error) error = r.error.message;
      } else {
        const r = await supabase.auth.admin.deleteUser(t.userId!, true);
        if (r.error && !isGone(r.error)) error = r.error.message;
      }
    } catch (e) {
      error = e instanceof Error ? e.message : "unknown error";
    }
    if (error === null) {
      await db.delete(cleanupTasks).where(eq(cleanupTasks.id, t.id));
      done++;
    } else {
      await db.update(cleanupTasks).set({ attempts: sql`${cleanupTasks.attempts} + 1`, lastError: error.slice(0, 300) }).where(eq(cleanupTasks.id, t.id));
      failed++;
    }
  }
  return { done, failed };
}
