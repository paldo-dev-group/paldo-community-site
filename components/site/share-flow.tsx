"use client";

import { useEffect, useState, useTransition } from "react";
import { previewEventLinkAction, shareEventAction } from "@/app/share/actions";
import { EventForm } from "@/components/site/event-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { EventFormValues } from "@/lib/events/form";

const DEFAULT_TIMEZONE = "Asia/Manila";

const EMPTY: EventFormValues = {
  url: "", title: "", startsAt: "", endsAt: "", timezone: DEFAULT_TIMEZONE, format: "", location: "", note: "",
  showAttribution: true, announceRequested: true,
};

type Phase =
  | { kind: "start" }
  | { kind: "form"; initial: EventFormValues; notice?: string; focus: "url" | "title"; run: number; coverDataUrl?: string };

/**
 * Sharing in two steps. Step 1 asks only for the link; "Get details" reads the page and opens the normal form with
 * what it found (all editable). "Enter details myself" opens the same form empty. Reading the page happens only
 * on the button press.
 */
export function ShareFlow() {
  const [phase, setPhase] = useState<Phase>({ kind: "start" });
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  // Move focus into the form that just opened, so keyboard and screen-reader users land in the right place.
  useEffect(() => {
    if (phase.kind === "form") document.getElementById(phase.focus)?.focus();
  }, [phase]);

  function getDetails() {
    setError("");
    start(async () => {
      const result = await previewEventLinkAction(link, DEFAULT_TIMEZONE);
      if (result.ok) {
        const p = result.preview;
        setPhase({
          kind: "form",
          run: Date.now(),
          focus: "title",
          coverDataUrl: result.cover?.dataUrl,
          notice: result.cover
            ? "Details and a cover image came from the link. Check them before submitting."
            : "Details came from the link. Check them before submitting.",
          initial: {
            ...EMPTY, url: link.trim(), title: p.title ?? "", note: p.note ?? "",
            startsAt: p.startsAt ?? "", endsAt: p.endsAt ?? "", location: p.location ?? "",
          },
        });
        return;
      }
      if (result.reason === "invalid_link" || result.reason === "rate_limited") {
        setError(result.message); // stay here and keep what was typed
        return;
      }
      // The page could not be read: open the form with the link kept so nothing is lost.
      setPhase({ kind: "form", run: Date.now(), focus: "title", notice: result.message, initial: { ...EMPTY, url: link.trim() } });
    });
  }

  if (phase.kind === "form") {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="text-sm text-muted-foreground">{phase.notice}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => setPhase({ kind: "start" })}>
            Start over
          </Button>
        </div>
        <EventForm
          key={phase.run} action={shareEventAction} initial={phase.initial} submitLabel="Submit for review"
          cover={{ initialDataUrl: phase.coverDataUrl }}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex flex-col gap-3"
        noValidate
        onSubmit={(e) => { e.preventDefault(); getDetails(); }}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="link">Event link</Label>
          <Input
            id="link" name="link" type="url" inputMode="url" placeholder="https://" required value={link}
            onChange={(e) => setLink(e.target.value)}
            aria-invalid={Boolean(error)} aria-describedby={error ? "link-hint link-error" : "link-hint"}
          />
          <p id="link-hint" className="text-sm text-muted-foreground">
            The page where people can read about or register for the event (https only). We&apos;ll try to read the
            title and date from it. You can change everything before submitting.
          </p>
          {error && <p id="link-error" role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <Button type="submit" disabled={pending || link.trim() === ""} className="self-start">
          {pending ? "Reading the link…" : "Get details"}
        </Button>
      </form>
      <div className="flex flex-col gap-1 border-t pt-4">
        <p className="text-sm text-muted-foreground">No link, or you prefer to type it all in?</p>
        <Button
          type="button" variant="outline" className="self-start"
          onClick={() => setPhase({ kind: "form", run: Date.now(), focus: "url", initial: EMPTY })}
        >
          Enter details myself
        </Button>
      </div>
    </div>
  );
}
