const OK: Record<string, string> = {
  approved: "Event approved and published.",
  changes_requested: "Changes requested. The sharer can edit and resubmit.",
  rejected: "Event rejected.",
  revision_approved: "Change approved and applied.",
  revision_rejected: "Change rejected.",
  unpublished: "Event unpublished.",
  restored: "Event restored (no new announcement was created).",
  cancelled: "Event marked as cancelled.",
  posted: "Marked as posted.",
  skipped: "Announcement skipped.",
};

const ERR: Record<string, string> = {
  forbidden: "You don't have permission to do that.",
  not_found: "That item no longer exists.",
  wrong_status: "Someone else already handled this.",
  self_approval: "You can't approve your own submission while another moderator is available.",
  event_started: "This event has already started, so it can't be approved.",
  conflict: "This changed after you opened it. Review the latest version, then try again.",
  reason_required: "Please add a short reason (at least 3 characters).",
  not_pending: "That announcement was already handled.",
  invalid: "Something was wrong with the request.",
};

export function Notice({ msg }: { msg?: string }) {
  if (!msg) return null;
  const isErr = msg.startsWith("error:");
  const text = isErr ? (ERR[msg.slice(6)] ?? "That didn't work.") : (OK[msg] ?? null);
  if (!text) return null;
  return (
    <p role={isErr ? "alert" : "status"}
      className={`rounded-md border p-3 text-sm ${isErr ? "border-destructive/40 bg-destructive/10" : "bg-muted"}`}>
      {text}
    </p>
  );
}
