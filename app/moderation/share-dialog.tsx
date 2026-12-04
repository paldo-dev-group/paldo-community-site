import { Modal } from "@/components/site/modal";
import { Button, buttonVariants } from "@/components/ui/button";
import type { QueueJob } from "@/lib/announcements/service";
import { markPostedAction } from "./actions";
import { LaterButton } from "./later-button";

/** Shown right after Approve: the event is live; now post it to the Paldo Events WhatsApp group. */
export function ShareDialog({ job }: { job: QueueJob }) {
  return (
    <Modal title="Post to Paldo Events" closeHref="/moderation">
      <>
          <p className="text-sm">
            <strong>{job.eventTitle}</strong> is published. Open WhatsApp, pick the {job.destinationLabel} group and press Send.
            Then tell us you posted it.
          </p>
          <blockquote className="max-h-40 overflow-y-auto whitespace-pre-line rounded-md border border-soft/30 p-3 text-sm text-muted-foreground">{job.text}</blockquote>
          <a href={job.shareUrl} target="_blank" rel="noopener noreferrer" className={buttonVariants()}>Open WhatsApp</a>
          <div className="flex flex-wrap items-center gap-2">
            <form action={markPostedAction}>
              <input type="hidden" name="jobId" value={job.id} />
              <input type="hidden" name="from" value="moderation" />
              <Button type="submit" variant="outline">I posted it</Button>
            </form>
            <LaterButton />
            <span className="text-xs text-muted-foreground">Later keeps it in the Share queue.</span>
          </div>
      </>
    </Modal>
  );
}
