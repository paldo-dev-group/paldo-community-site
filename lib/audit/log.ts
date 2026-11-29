import type { Db } from "@/lib/db/client";
import { auditLogs } from "@/lib/db/schema";

type Executor = Pick<Db, "insert">;

export type AuditEntry = {
  actorId: string | null; // null = system (e.g. scheduled expiry)
  action: string; // e.g. "event.shared"
  entityType: "event" | "event_revision" | "profile" | "announcement_job" | "recap_post" | "recap_photo" | "report";
  entityId: string;
  metadata?: Record<string, string | number | boolean | null>;
};

/** Pass the transaction handle so the audit row commits or rolls back with the change. */
export async function writeAudit(ex: Executor, e: AuditEntry): Promise<void> {
  await ex.insert(auditLogs).values({
    actorId: e.actorId,
    action: e.action,
    entityType: e.entityType,
    entityId: e.entityId,
    metadata: e.metadata ?? {},
  });
}
