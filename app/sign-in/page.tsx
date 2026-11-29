import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { safeNextPath } from "@/lib/auth/safe-redirect";
import { signInWithProvider } from "./actions";

const ERROR_MESSAGES: Record<string, string> = {
  missing_code: "Sign-in didn't complete. Please try again.",
  auth_failed: "We couldn't sign you in. Please try again.",
  invalid_provider: "Unknown sign-in method.",
  account_unavailable: "This account is not available. Contact a moderator.",
};

// Static shell; the query-string-dependent part streams in (Cache Components).
export default function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md items-center px-4">
      <Card className="w-full">
        <CardHeader>
          <CardTitle><h1>Join Paldo Developers Group</h1></CardTitle>
          <CardDescription>Sign in to share events and see who&apos;s going.</CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
            <SignInButtons searchParams={searchParams} />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}

async function SignInButtons({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const params = await searchParams;
  const next = safeNextPath(params.next, "/");
  const error = params.error ? ERROR_MESSAGES[params.error] : undefined;

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {params.error === "account_unavailable" && (
        <p className="text-sm text-muted-foreground">
          If you are suspended and want your account deleted, you can do that from{" "}
          <Link href="/settings/account" className="underline">your account page</Link>.
        </p>
      )}
      <form action={signInWithProvider}>
        <input type="hidden" name="provider" value="google" />
        <input type="hidden" name="next" value={next} />
        <Button type="submit" className="w-full" variant="outline">
          Continue with Google
        </Button>
      </form>
      <form action={signInWithProvider}>
        <input type="hidden" name="provider" value="github" />
        <input type="hidden" name="next" value={next} />
        <Button type="submit" className="w-full" variant="outline">
          Continue with GitHub
        </Button>
      </form>
    </div>
  );
}
