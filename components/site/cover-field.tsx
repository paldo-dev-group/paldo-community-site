"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { prepareForUpload } from "@/app/events/[slug]/resize-photo";
import { Button } from "@/components/ui/button";

type Origin = "link" | "upload";

/**
 * The cover picker inside the share and edit forms. The chosen image lives in a real file input, so it is submitted
 * with the rest of the form and the server checks and re-encodes it again. A cover fetched from the pasted page is
 * placed in that same input, so a member can keep, replace or remove it like any other choice.
 */
export function CoverField({ initialDataUrl, existingSrc, error }: {
  initialDataUrl?: string; // a cover read from the pasted page (share flow)
  existingSrc?: string; // the cover already saved on the event (edit page)
  error?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const objectUrl = useRef<string | null>(null);
  const [src, setSrc] = useState<string | null>(initialDataUrl ?? existingSrc ?? null);
  const [origin, setOrigin] = useState<Origin | null>(initialDataUrl ? "link" : null);
  const [removed, setRemoved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  function putFile(file: File | null) {
    const list = new DataTransfer();
    if (file) list.items.add(file);
    if (input.current) input.current.files = list.files;
  }

  function forgetObjectUrl() {
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = null;
  }

  // Put the fetched cover into the form's file field, so it is submitted with everything else.
  useEffect(() => {
    if (!initialDataUrl) return;
    let cancelled = false;
    fetch(initialDataUrl)
      .then((r) => r.blob())
      .then((blob) => { if (!cancelled) putFile(new File([blob], "cover.webp", { type: "image/webp" })); })
      .catch(() => { if (!cancelled) setNote("We couldn't keep the image from the link. You can upload one instead."); });
    return () => { cancelled = true; };
  }, [initialDataUrl]);

  // After a submit that came back with errors the browser clears file inputs. Bring back what we can.
  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const onReset = () => {
      forgetObjectUrl();
      setRemoved(false);
      setNote("");
      if (initialDataUrl) {
        setSrc(initialDataUrl);
        setOrigin("link");
        fetch(initialDataUrl).then((r) => r.blob()).then((b) => putFile(new File([b], "cover.webp", { type: "image/webp" }))).catch(() => {});
      } else {
        setSrc(existingSrc ?? null);
        setOrigin(null);
        if (src && src !== existingSrc) setNote("Please choose your image again.");
      }
    };
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [initialDataUrl, existingSrc, src]);

  useEffect(() => forgetObjectUrl, []);

  async function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setNote("");
    setBusy(true);
    const prepared = await prepareForUpload(file);
    setBusy(false);
    if (!prepared.ok) {
      putFile(null);
      setNote(prepared.error);
      return;
    }
    putFile(prepared.file);
    forgetObjectUrl();
    objectUrl.current = URL.createObjectURL(prepared.file);
    setSrc(objectUrl.current);
    setOrigin("upload");
    setRemoved(false);
    setNote("Image ready. It will be cropped to the cover shape when you submit.");
  }

  const uploadButton = useRef<HTMLButtonElement>(null);

  function remove() {
    putFile(null);
    forgetObjectUrl();
    setSrc(null);
    setOrigin(null);
    setRemoved(Boolean(existingSrc));
    setNote("Image removed.");
    uploadButton.current?.focus(); // the Remove button disappears, so keep keyboard focus somewhere sensible
  }

  return (
    <div className="flex flex-col gap-2">
      <span id="cover-label" className="text-sm font-medium">Cover image (optional)</span>
      {src ? (
        // A preview of a local or data address: the optimizer in next/image can't help here.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="Cover image preview" className="aspect-[1200/630] w-full max-w-md rounded-md border object-cover" />
      ) : (
        <div className="flex aspect-[1200/630] w-full max-w-md items-center justify-center rounded-md border border-dashed text-sm text-muted-foreground">
          No cover image
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button ref={uploadButton} type="button" variant="outline" onClick={() => input.current?.click()} disabled={busy} aria-describedby="cover-hint">
          {src ? "Replace image" : "Upload an image"}
        </Button>
        {src && <Button type="button" variant="outline" onClick={remove} disabled={busy}>Remove image</Button>}
      </div>
      <input
        ref={input} type="file" name="cover" accept="image/jpeg,image/png,image/webp" className="sr-only"
        tabIndex={-1} aria-labelledby="cover-label" aria-describedby="cover-hint" aria-invalid={error ? true : undefined} onChange={onPick}
      />
      <input type="hidden" name="coverOrigin" value={origin ?? ""} />
      {removed && <input type="hidden" name="removeCover" value="on" />}
      <p id="cover-hint" className="text-sm text-muted-foreground">
        {origin === "link"
          ? "This image came from the event page. Remove it if you'd rather not use it."
          : "Only upload an image you made or have permission to use. JPEG, PNG or WebP."}
      </p>
      <p role="status" aria-live="polite" className="text-sm text-muted-foreground">{busy ? "Getting the image ready…" : note}</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
