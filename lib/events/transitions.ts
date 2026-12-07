// Single source of truth for event status changes (plan §6.3).

export const EVENT_STATUSES = [
  "pending_review", "changes_requested", "withdrawn", "rejected",
  "expired", "published", "unpublished", "cancelled",
] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

const ALLOWED: Record<EventStatus, readonly EventStatus[]> = {
  pending_review: ["withdrawn", "changes_requested", "rejected", "expired", "published"],
  changes_requested: ["pending_review"],
  withdrawn: [],
  rejected: [],
  expired: [],
  published: ["unpublished", "cancelled"],
  unpublished: ["published"],
  cancelled: [],
};

/** Statuses visible to guests and members on public pages. */
export const PUBLIC_STATUSES: readonly EventStatus[] = ["published", "cancelled"];

export class InvalidTransitionError extends Error {
  constructor(readonly from: EventStatus, readonly to: EventStatus) {
    super(`Invalid event transition: ${from} -> ${to}`);
  }
}

export function canTransition(from: EventStatus, to: EventStatus): boolean {
  return ALLOWED[from].includes(to);
}

export function assertTransition(from: EventStatus, to: EventStatus): void {
  if (!canTransition(from, to)) throw new InvalidTransitionError(from, to);
}

// ---- Material fields (plan §6.4): edits to these on a published event need re-review ----

export const MATERIAL_FIELDS = [
  "url", "title", "startsAt", "endsAt", "timezone", "format", "location", "organizer", "note",
] as const;
export type MaterialField = (typeof MATERIAL_FIELDS)[number];

type Comparable = Partial<Record<MaterialField, unknown>>;

function same(a: unknown, b: unknown): boolean {
  if (a instanceof Date || b instanceof Date) {
    return (a instanceof Date ? a.getTime() : a ?? null) === (b instanceof Date ? b.getTime() : b ?? null);
  }
  return (a ?? null) === (b ?? null);
}

/** Names of material fields whose values differ between the live event and the proposal. */
export function changedMaterialFields(current: Comparable, proposed: Comparable): MaterialField[] {
  return MATERIAL_FIELDS.filter((f) => !same(current[f], proposed[f]));
}
