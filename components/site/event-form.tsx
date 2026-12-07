"use client";

import { useActionState } from "react";
import { CoverField } from "@/components/site/cover-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { EventFormState, EventFormValues } from "@/lib/events/form";

const TIMEZONES = ["Asia/Manila", "UTC", "Asia/Singapore", "Asia/Tokyo", "America/Los_Angeles", "America/New_York", "Europe/London"];

function Field({ id, label, hint, error, children }: {
  id: string; label: string; hint?: string; error?: string; children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p id={`${id}-hint`} className="text-sm text-muted-foreground">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

const describe = (id: string, hint: boolean, error: boolean) =>
  [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;

export function EventForm({
  action, initial, submitLabel, extraFields, cover, secondary,
}: {
  action: (prev: EventFormState, fd: FormData) => Promise<EventFormState>;
  initial: EventFormValues;
  submitLabel: string;
  extraFields?: React.ReactNode;
  /** An extra button beside the submit button (e.g. Cancel). */
  secondary?: React.ReactNode;
  /** Show the cover picker. `initialDataUrl` is a cover read from the page; `existingSrc` is the saved one. */
  cover?: { initialDataUrl?: string; existingSrc?: string };
}) {
  const [state, formAction, pending] = useActionState<EventFormState, FormData>(action, {});
  const v = state.values ?? initial;
  const e = state.errors ?? {};
  const err = (k: string) => e[k]?.[0];

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      {extraFields}
      {(state.message || err("form")) && (
        <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
          {state.message ?? err("form")}
        </p>
      )}

      <Field id="url" label="Event link" hint="The page where people can read about or register for the event (https only)." error={err("url")}>
        <Input id="url" name="url" type="url" inputMode="url" defaultValue={v.url} required placeholder="https://"
          aria-invalid={Boolean(err("url"))} aria-describedby={describe("url", true, Boolean(err("url")))} />
      </Field>

      {cover && <CoverField initialDataUrl={cover.initialDataUrl} existingSrc={cover.existingSrc} error={err("cover")} />}

      <Field id="title" label="Title" error={err("title")}>
        <Input id="title" name="title" defaultValue={v.title} maxLength={120} required
          aria-invalid={Boolean(err("title"))} aria-describedby={describe("title", false, Boolean(err("title")))} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="startsAt" label="Starts" error={err("startsAt")}>
          <Input id="startsAt" name="startsAt" type="datetime-local" defaultValue={v.startsAt} required
            aria-invalid={Boolean(err("startsAt"))} aria-describedby={describe("startsAt", false, Boolean(err("startsAt")))} />
        </Field>
        <Field id="endsAt" label="Ends (optional)" error={err("endsAt")}>
          <Input id="endsAt" name="endsAt" type="datetime-local" defaultValue={v.endsAt}
            aria-invalid={Boolean(err("endsAt"))} aria-describedby={describe("endsAt", false, Boolean(err("endsAt")))} />
        </Field>
      </div>

      <Field id="timezone" label="Timezone" hint="The times above are in this timezone." error={err("timezone")}>
        <select id="timezone" name="timezone" defaultValue={v.timezone || "Asia/Manila"}
          className="h-10 rounded-lg border bg-background px-2 text-sm" aria-describedby="timezone-hint">
          {(TIMEZONES.includes(v.timezone) || !v.timezone ? TIMEZONES : [v.timezone, ...TIMEZONES]).map((tz) => (
            <option key={tz} value={tz}>{tz}</option>
          ))}
        </select>
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="format" label="Format (optional)" error={err("format")}>
          <select id="format" name="format" defaultValue={v.format}
            className="h-10 rounded-lg border bg-background px-2 text-sm">
            <option value="">Not specified</option>
            <option value="online">Online</option>
            <option value="in_person">In person</option>
            <option value="hybrid">Hybrid</option>
          </select>
        </Field>
        <Field id="location" label="Location (optional)" error={err("location")}>
          <Input id="location" name="location" defaultValue={v.location} maxLength={120}
            aria-invalid={Boolean(err("location"))} aria-describedby={describe("location", false, Boolean(err("location")))} />
        </Field>
      </div>

      <Field id="organizer" label="Organizer (optional)" hint="Who is hosting the event, such as a community or company." error={err("organizer")}>
        <Input id="organizer" name="organizer" defaultValue={v.organizer} maxLength={80}
          aria-invalid={Boolean(err("organizer"))} aria-describedby={describe("organizer", true, Boolean(err("organizer")))} />
      </Field>

      <Field id="note" label="Note (optional)" hint="Up to 280 characters. Plain text." error={err("note")}>
        <Textarea id="note" name="note" defaultValue={v.note} maxLength={280} rows={3}
          aria-invalid={Boolean(err("note"))} aria-describedby={describe("note", true, Boolean(err("note")))} />
      </Field>

      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Options</legend>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="showAttribution" defaultChecked={v.showAttribution} className="mt-1" />
          <span>Show my name as the person who shared this</span>
        </label>
      </fieldset>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
        {secondary}
      </div>
    </form>
  );
}
