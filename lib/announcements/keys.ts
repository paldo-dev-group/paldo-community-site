// Database-enforced uniqueness for announcement jobs (plan §10.4).
// New-event keys deliberately exclude the revision: editing an event must never re-send it.

export type JobType = "new_event" | "update" | "cancelled" | "digest";

export function idempotencyKey(
  type: Exclude<JobType, "digest">,
  eventId: string,
  destinationId: string,
  revision?: number,
): string {
  switch (type) {
    case "new_event":
      return `NEW_EVENT:${eventId}:${destinationId}`;
    case "cancelled":
      return `CANCELLED:${eventId}:${destinationId}`;
    case "update":
      if (revision === undefined) throw new Error("update jobs need a revision");
      return `UPDATE:${eventId}:${destinationId}:${revision}`;
  }
}
