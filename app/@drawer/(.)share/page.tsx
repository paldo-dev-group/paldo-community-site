import { Suspense } from "react";
import { Drawer } from "@/components/site/drawer";
import { ShareFlow } from "@/components/site/share-flow";
import { requireProfile } from "@/lib/auth/session";

/** Opened by "+ Event": the share form slides in over the current page. A direct visit to /share renders the full page. */
export default function ShareDrawer() {
  return (
    <Drawer title="Share new event">
      <p className="mb-4 text-muted-foreground">
        Let everyone know about the latest events in tech, so you&apos;re not there by yourself but with a gang.
        A moderator will review it before it goes live.
      </p>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <DrawerForm />
      </Suspense>
    </Drawer>
  );
}

async function DrawerForm() {
  await requireProfile();
  return <ShareFlow inDrawer />;
}
