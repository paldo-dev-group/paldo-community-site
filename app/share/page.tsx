import { Suspense } from "react";
import { ShareFlow } from "@/components/site/share-flow";
import { requireProfile } from "@/lib/auth/session";

export const metadata = { title: "Share an event" };

export default function SharePage() {
  return (
    <main className="mx-auto w-full max-w-3xl flex flex-col gap-4">
      <h1 className="text-2xl font-bold tracking-tight">Share an event</h1>
      <p className="text-muted-foreground">
        Paste the link and we&apos;ll fill in what we can, or enter the details yourself. A moderator will review it before it goes live.
      </p>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <ShareForm />
      </Suspense>
    </main>
  );
}

async function ShareForm() {
  await requireProfile();
  return <ShareFlow />;
}
