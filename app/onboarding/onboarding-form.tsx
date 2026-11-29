"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { completeOnboarding, type OnboardingState } from "./actions";

export function OnboardingForm({
  defaultName,
  defaultUsername,
  next,
}: {
  defaultName: string;
  defaultUsername: string;
  next: string;
}) {
  const [state, action, pending] = useActionState<OnboardingState, FormData>(
    completeOnboarding,
    {},
  );
  const e = state.errors ?? {};

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="next" value={next} />

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="displayName">Display name</Label>
        <Input
          id="displayName"
          name="displayName"
          defaultValue={state.values?.displayName ?? defaultName}
          maxLength={60}
          required
          aria-invalid={Boolean(e.displayName)}
          aria-describedby={e.displayName ? "displayName-error" : undefined}
        />
        {e.displayName && (
          <p id="displayName-error" role="alert" className="text-sm text-destructive">
            {e.displayName[0]}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="username">Username</Label>
        <Input
          id="username"
          name="username"
          defaultValue={state.values?.username ?? defaultUsername}
          maxLength={30}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          aria-invalid={Boolean(e.username)}
          aria-describedby="username-hint username-error"
        />
        <p id="username-hint" className="text-sm text-muted-foreground">
          3–30 lowercase letters, numbers, or hyphens.
        </p>
        {e.username && (
          <p id="username-error" role="alert" className="text-sm text-destructive">
            {e.username[0]}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="acceptGuidelines" className="mt-1" />
          <span>
            I agree to follow the{" "}
            <a href="/guidelines" target="_blank" rel="noopener" className="underline underline-offset-2">community guidelines</a>
            {" "}(opens in a new tab).
          </span>
        </label>
        {e.acceptGuidelines && (
          <p role="alert" className="text-sm text-destructive">
            {e.acceptGuidelines[0]}
          </p>
        )}
      </div>

      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Create my profile"}
      </Button>
    </form>
  );
}
