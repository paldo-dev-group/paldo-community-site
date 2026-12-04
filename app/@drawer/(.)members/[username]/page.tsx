import { Suspense } from "react";
import { connection } from "next/server";
import { Drawer } from "@/components/site/drawer";
import { MemberProfile } from "@/app/members/[username]/member-profile";

type Props = { params: Promise<{ username: string }> };

/** Opened by a click on a member: the profile slides in over the page. A direct visit renders the full page instead. */
export default function MemberDrawer({ params }: Props) {
  return (
    <Drawer title="Member">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Body params={params} />
      </Suspense>
    </Drawer>
  );
}

async function Body({ params }: Props) {
  await connection();
  const { username } = await params;
  return <MemberProfile username={username} headingLevel={2} />;
}
