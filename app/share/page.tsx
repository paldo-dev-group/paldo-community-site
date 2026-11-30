import { Suspense } from "react";
import { EventForm } from "@/components/site/event-form";
import { requireProfile } from "@/lib/auth/session";
import type { EventFormValues } from "@/lib/events/form";
import { shareEventAction } from "./actions";

export const metadata = { title: "Share an event" };

const EMPTY: EventFormValues = {
  url: "", title: "", startsAt: "", endsAt: "", timezone: "Asia/Manila", format: "", location: "", note: "",
  showAttribution: true, announceRequested: true,
};

export default function SharePage() {
  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold tracking-tight">Share an event</h1>
      <p className="text-muted-foreground">
        Paste the link, add a title and when it starts. A moderator will review it before it goes live.
      </p>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <ShareForm />
      </Suspense>
    </main>
  );
}

async function ShareForm() {
  await requireProfile();
  return <EventForm action={shareEventAction} initial={EMPTY} submitLabel="Submit for review" prefill />;
}
