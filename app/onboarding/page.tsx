import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAuthUser, getProfileById } from "@/lib/auth/session";
import { safeNextPath } from "@/lib/auth/safe-redirect";
import { suggestUsername } from "@/lib/validation/profile";
import { OnboardingForm } from "./onboarding-form";

// Static shell; the session/query-dependent part streams in (Cache Components).
export default function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md items-center px-4">
      <Card className="w-full">
        <CardHeader>
          <CardTitle><h1>Welcome to Paldo</h1></CardTitle>
          <CardDescription>Pick how you&apos;ll appear to other members.</CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
            <OnboardingContent searchParams={searchParams} />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}

async function OnboardingContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next: rawNext } = await searchParams;
  const next = safeNextPath(rawNext, "/");

  const user = await getAuthUser();
  if (!user) redirect("/sign-in");

  // Returning members skip onboarding.
  if (await getProfileById(user.id)) redirect(next);

  const meta = user.user_metadata ?? {};
  const defaultName = String(meta.full_name ?? meta.name ?? "");
  const defaultUsername = suggestUsername(meta.user_name ?? meta.preferred_username ?? user.email);

  return <OnboardingForm defaultName={defaultName} defaultUsername={defaultUsername} next={next} />;
}
