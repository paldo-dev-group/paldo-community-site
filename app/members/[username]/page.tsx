import { Suspense } from "react";
import { connection } from "next/server";
import { MemberProfile } from "./member-profile";

export const metadata = { title: "Member" };

type Props = { params: Promise<{ username: string }> };

export default function MemberPage({ params }: Props) {
  return (
    <main className="mx-auto w-full max-w-2xl">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Member params={params} />
      </Suspense>
    </main>
  );
}

async function Member({ params }: Props) {
  await connection();
  const { username } = await params;
  return <MemberProfile username={username} headingLevel={1} />;
}
