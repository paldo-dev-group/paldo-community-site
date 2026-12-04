const OK: Record<string, string> = {
  approved: "Event approved and published.",
  approved_no_announcement: "Event approved and published, but no WhatsApp group is set up for this environment, so no announcement was created.",
  changes_requested: "Changes requested. The sharer can edit and resubmit.",
  rejected: "Event rejected.",
  revision_approved: "Change approved and applied.",
  revision_rejected: "Change rejected.",
  unpublished: "Event unpublished.",
  restored: "Event restored (no new announcement was created).",
  cancelled: "Event marked as cancelled.",
  posted: "Marked as posted.",
  skipped: "Announcement skipped.",
  avatar_saved: "Photo updated.",
  avatar_removed: "Photo removed.",
  link_removed: "Link removed.",
  recap_posted: "Your recap is posted.",
  recap_photos_added: "Photos added.",
  recap_saved: "Recap updated.",
  recap_deleted: "Recap deleted.",
  recap_photo_deleted: "Photo removed.",
  reported: "Thanks. A moderator will take a look.",
  report_hidden: "Hidden. It no longer appears anywhere.",
  report_dismissed: "Report dismissed.",
  member_suspended: "Member suspended.",
  member_reinstated: "Member reinstated.",
  cleanup_done: "Cleanup finished.",
  cover_removed: "Cover image removed. The file is deleted when cleanup next runs.",
};

const ERR: Record<string, string> = {
  forbidden: "You don't have permission to do that.",
  not_found: "That item no longer exists.",
  wrong_status: "Someone else already handled this.",
  self_approval: "You can't approve your own submission while another moderator is available.",
  event_started: "This event (or its new start time) has already started, so it can't be approved.",
  conflict: "This changed after you opened it. Review the latest version, then try again.",
  reason_required: "Please add a short reason (at least 3 characters).",
  not_editable: "That event's cover can't be changed in its current state.",
  rate_limited: "You're doing that a lot. Please wait a few minutes and try again.",
  cleanup_failed: "Some removals failed again. They stay queued; check the Supabase status and try later.",
  self: "You can't do that to your own account.",
  last_admin: "You are the only admin, so you can't delete your account. Make someone else an admin first.",
  confirm_mismatch: "That doesn't match your username. Nothing was deleted.",
  not_pending: "That announcement was already handled.",
  invalid: "Something was wrong with the request.",
  not_open: "This event has ended or is no longer open for answers.",
  avatar_empty: "Choose a photo to upload.",
  avatar_too_large: "That photo is larger than 5 MB.",
  avatar_bad_type: "Please upload a JPEG, PNG or WebP image.",
  avatar_too_small: "That photo is too small. Use one at least 64 pixels wide and tall.",
  avatar_unreadable: "We couldn't read that image. Try a different one.",
  avatar_storage: "We couldn't save your photo. Please try again.",
  limit: "You've reached the limit for recaps or photos on this event.",
  report_limit: "You have 20 reports waiting for a moderator. Please wait until they're reviewed.",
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
