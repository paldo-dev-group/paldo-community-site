"use client";

import { useRef, useState, useTransition } from "react";
import { previewEventLinkAction } from "@/app/share/actions";
import { Button } from "@/components/ui/button";

const FIELDS = [
  ["title", "title"],
  ["note", "note"],
  ["startsAt", "start time"],
  ["endsAt", "end time"],
  ["location", "location"],
] as const;

type Status = { kind: "ok" | "error"; text: string } | null;

/** "Fill from link": asks the server to read the pasted page, then fills only the fields that are still empty. */
export function LinkPrefill() {
  const box = useRef<HTMLDivElement>(null);
  const [pending, start] = useTransition();
  const [status, setStatus] = useState<Status>(null);

  function field(form: HTMLFormElement, name: string) {
    return form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null;
  }

  function run() {
    const form = box.current?.closest("form");
    if (!form) return;
    const url = field(form, "url")?.value ?? "";
    const timezone = field(form, "timezone")?.value ?? "Asia/Manila";
    setStatus(null);
    start(async () => {
      const result = await previewEventLinkAction(url, timezone);
      if (!result.ok) {
        setStatus({ kind: "error", text: result.message });
        return;
      }
      const filled: string[] = [];
      for (const [name, label] of FIELDS) {
        const value = result.preview[name];
        const el = field(form, name);
        if (value && el && el.value.trim() === "") {
          el.value = value; // never overwrite what the member already typed
          filled.push(label);
        }
      }
      setStatus(
        filled.length > 0
          ? { kind: "ok", text: `Filled in the ${filled.join(", ")}. These came from the link. Check them before submitting.` }
          : { kind: "ok", text: "Nothing to fill in: those fields already have something in them." },
      );
    });
  }

  return (
    <div ref={box} className="flex flex-col gap-1.5">
      <Button type="button" variant="outline" onClick={run} disabled={pending} className="self-start">
        {pending ? "Reading the link…" : "Fill from link"}
      </Button>
      <p role="status" aria-live="polite" className={status?.kind === "error" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
        {status?.text}
      </p>
    </div>
  );
}
