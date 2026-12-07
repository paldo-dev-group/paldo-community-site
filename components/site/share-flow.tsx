"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { previewEventLinkAction, shareEventAction } from "@/app/share/actions";
import { EventForm } from "@/components/site/event-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { EventFormValues } from "@/lib/events/form";

const DEFAULT_TIMEZONE = "Asia/Manila";

const EMPTY: EventFormValues = {
  url: "", title: "", startsAt: "", endsAt: "", timezone: DEFAULT_TIMEZONE, format: "", location: "", organizer: "", note: "",
  showAttribution: true, announceRequested: true,
};

type Info = { initial: EventFormValues; notice?: string; run: number; coverDataUrl?: string };

const tabClass = "inline-flex h-8 items-center rounded-[10px] px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/**
 * Sharing with two tabs. "Use link" asks only for the link; "Get details" reads the page (only on that button press)
 * and opens "Use event info" with what it found (all editable). "Use event info" is the normal form, empty if nothing
 * was read. Both panels stay mounted, so what was typed survives switching tabs.
 */
export function ShareFlow({ inDrawer = false }: { inDrawer?: boolean }) {
  const router = useRouter();
  const [tab, setTab] = useState<"link" | "info">("link");
  const [info, setInfo] = useState<Info>({ initial: EMPTY, run: 0 });
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [focusReq, setFocusReq] = useState<{ id: string; n: number } | null>(null);

  // Move focus into what just opened, so keyboard and screen-reader users land in the right place.
  useEffect(() => {
    if (focusReq) document.getElementById(focusReq.id)?.focus();
  }, [focusReq]);

  const show = (t: "link" | "info") => {
    setTab(t);
    if (t === "info") setFocusReq({ id: "url", n: Date.now() });
  };

  function getDetails() {
    setError("");
    start(async () => {
      const result = await previewEventLinkAction(link, DEFAULT_TIMEZONE);
      if (result.ok) {
        const p = result.preview;
        setInfo({
          run: Date.now(),
          coverDataUrl: result.cover?.dataUrl,
          notice: result.cover
            ? "Details and a cover image came from the link. Check them before submitting."
            : "Details came from the link. Check them before submitting.",
          initial: {
            ...EMPTY, url: link.trim(), title: p.title ?? "", note: p.note ?? "",
            startsAt: p.startsAt ?? "", endsAt: p.endsAt ?? "", location: p.location ?? "", organizer: p.organizer ?? "",
          },
        });
        setTab("info");
        setFocusReq({ id: "title", n: Date.now() });
        return;
      }
      if (result.reason === "invalid_link" || result.reason === "rate_limited") {
        setError(result.message); // stay here and keep what was typed
        return;
      }
      // The page could not be read: open the form with the link kept so nothing is lost.
      setInfo({ run: Date.now(), notice: result.message, initial: { ...EMPTY, url: link.trim() } });
      setTab("info");
      setFocusReq({ id: "title", n: Date.now() });
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label="How to share" className="flex items-center gap-2">
        <button type="button" aria-pressed={tab === "link"} onClick={() => show("link")}
          className={`${tabClass} ${tab === "link" ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
          Use link
        </button>
        <button type="button" aria-pressed={tab === "info"} onClick={() => show("info")}
          className={`${tabClass} ${tab === "info" ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
          Use event info
        </button>
      </div>

      <div hidden={tab !== "link"}>
        <form className="flex flex-col gap-3" noValidate onSubmit={(e) => { e.preventDefault(); getDetails(); }}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="link">Link to fill from</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="link" name="link" type="url" inputMode="url" placeholder="Enter the full URL of the event (Luma, Meetup, ...)" required value={link}
                onChange={(e) => setLink(e.target.value)}
                aria-invalid={Boolean(error)} aria-describedby={error ? "link-hint link-error" : "link-hint"}
              />
              <Button type="submit" disabled={pending || link.trim() === ""}>
                {pending ? "Reading the link…" : "Get details"}
              </Button>
            </div>
            <p id="link-hint" className="text-sm text-muted-foreground">
              The page where people can read about or register for the event (https only). We&apos;ll try to read the
              title and date from it. You can change everything before submitting.
            </p>
            {error && <p id="link-error" role="alert" className="text-sm text-destructive">{error}</p>}
          </div>
        </form>
      </div>

      <div hidden={tab !== "info"}>
        <div className="flex flex-col gap-4">
          {info.notice && <p role="status" className="text-sm text-muted-foreground">{info.notice}</p>}
          <EventForm
            key={info.run} action={shareEventAction} initial={info.initial} submitLabel="Submit for review"
            cover={{ initialDataUrl: info.coverDataUrl }}
            secondary={
              <Button type="button" variant="outline" onClick={() => (inDrawer ? router.back() : router.push("/events"))}>
                Cancel
              </Button>
            }
          />
        </div>
      </div>
    </div>
  );
}
