"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    // The server has already logged the details; this only helps while developing.
    if (process.env.NODE_ENV !== "production") console.error(error);
  }, [error]);

  return (
    <main className="mx-auto w-full max-w-3xl flex flex-col items-start gap-3">
      <h1 className="text-2xl font-bold tracking-tight">Something went wrong</h1>
      <p role="alert" className="text-muted-foreground">
        We couldn&apos;t load this page. You can try again, or come back in a few minutes.
      </p>
      <Button type="button" onClick={() => retry()}>Try again</Button>
    </main>
  );
}
