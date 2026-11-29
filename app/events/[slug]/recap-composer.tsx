"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createRecapPostAction, refreshEventAction } from "./recap-actions";
import { prepareForUpload } from "./resize-photo";

// Originals can be large phone photos; each one is shrunk in the browser before upload (see resize-photo.ts).
const MAX_ORIGINAL_BYTES = 40 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

const ERROR_TEXT: Record<string, string> = {
  not_open: "Recaps open once the event has started.",
  limit: "You've reached the limit for photos or posts on this event.",
  invalid: "That didn't look right. Check the text and try again.",
  forbidden: "You can't add to this post.",
  not_found: "That post is no longer available.",
  too_large: "Still too large to upload.",
  bad_type: "Not a JPEG, PNG or WebP photo.",
  too_small: "Too small (at least 64 pixels wide and tall).",
  unreadable: "We couldn't read that image.",
  storage_failed: "Couldn't save it. Try again.",
  unauthorized: "Please sign in again.",
  rate_limited: "Too many uploads in a short time. Wait a few minutes, then try again.",
};

type Item = { file: File; alt: string; state: "queued" | "uploading" | "done" | "failed"; error?: string };

/**
 * Creates a recap (text + photos) or, with `postId`, adds photos to an existing one.
 * Photos upload one request at a time, so each one has its own progress and error.
 */
export function RecapComposer({ eventId, slug, postId, slotsLeft = 10 }: { eventId: string; slug: string; postId?: string; slotsLeft?: number }) {
  const formId = useId();
  const router = useRouter();
  const [body, setBody] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const previews = useMemo(() => items.map((i) => URL.createObjectURL(i.file)), [items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  function pick(files: FileList | null) {
    if (!files) return;
    const next: Item[] = [...items];
    const problems: string[] = [];
    for (const file of Array.from(files)) {
      if (next.length >= slotsLeft) { problems.push(`Only ${slotsLeft} photo${slotsLeft === 1 ? "" : "s"} can be added here.`); break; }
      if (!TYPES.includes(file.type)) { problems.push(`${file.name}: please use a JPEG, PNG or WebP photo.`); continue; }
      if (file.size > MAX_ORIGINAL_BYTES) { problems.push(`${file.name}: larger than 40 MB.`); continue; }
      next.push({ file, alt: "", state: "queued" });
    }
    setItems(next);
    setMessage(problems.length ? problems.join(" ") : null);
    if (fileInput.current) fileInput.current.value = "";
  }

  const update = (i: number, patch: Partial<Item>) => setItems((cur) => cur.map((it, n) => (n === i ? { ...it, ...patch } : it)));

  async function upload(targetPost: string, i: number): Promise<boolean> {
    const item = items[i];
    update(i, { state: "uploading", error: undefined });
    // Shrink first so the request stays small; the server still validates and re-encodes everything.
    const prepared = await prepareForUpload(item.file);
    if (!prepared.ok) { update(i, { state: "failed", error: prepared.error }); return false; }
    const fd = new FormData();
    fd.set("postId", targetPost);
    fd.set("alt", item.alt);
    fd.set("file", prepared.file);
    try {
      const res = await fetch("/api/recap-photos", { method: "POST", body: fd });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && json.ok) { update(i, { state: "done" }); return true; }
      update(i, { state: "failed", error: ERROR_TEXT[json.error ?? ""] ?? "Upload failed." });
    } catch {
      update(i, { state: "failed", error: "Network problem. Try again." });
    }
    return false;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!postId && !body.trim() && items.length === 0) { setMessage("Write something or add a photo first."); return; }
    if (postId && items.length === 0) { setMessage("Choose at least one photo."); return; }
    setBusy(true);
    setMessage(null);

    let target = postId;
    if (!target) {
      const r = await createRecapPostAction({ eventId, body });
      if (!r.ok) { setMessage(ERROR_TEXT[r.error] ?? "Couldn't post your recap."); setBusy(false); return; }
      target = r.postId;
    }
    let failed = 0;
    for (let i = 0; i < items.length; i++) {
      if (items[i].state === "done") continue;
      if (!(await upload(target, i))) failed++;
    }
    await refreshEventAction(slug);
    setBusy(false);
    if (failed === 0) {
      setBody(""); setItems([]);
      router.push(`/events/${slug}?msg=${postId ? "recap_photos_added" : "recap_posted"}#recaps`);
      router.refresh();
    } else {
      setMessage(`${failed} photo${failed === 1 ? "" : "s"} didn't upload. Your recap is posted; you can add them again from your post.`);
      setItems((cur) => cur.filter((it) => it.state !== "done"));
    }
  }

  return (
    <form onSubmit={submit} aria-labelledby={`${formId}-h`} className="flex flex-col gap-3 rounded-lg border p-4">
      <h3 id={`${formId}-h`} className="font-medium">{postId ? "Add photos" : "Post a recap"}</h3>
      {!postId && (
        <div className="flex flex-col gap-1">
          <label htmlFor={`${formId}-body`} className="text-sm font-medium">What happened? (optional)</label>
          <Textarea id={`${formId}-body`} value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)} disabled={busy} />
          <span className="text-xs text-muted-foreground">{body.length}/2000. Plain text.</span>
        </div>
      )}
      <div className="flex flex-col gap-1">
        <label htmlFor={`${formId}-files`} className="text-sm font-medium">Photos (JPEG, PNG or WebP; shrunk on your device before upload; {slotsLeft} left)</label>
        <Input id={`${formId}-files`} ref={fileInput} type="file" multiple accept={TYPES.join(",")} disabled={busy || slotsLeft === 0} onChange={(e) => pick(e.target.files)} />
      </div>

      {items.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2" aria-label="Photos to upload">
          {items.map((it, i) => (
            <li key={`${it.file.name}-${i}`} className="flex gap-3 rounded-md border p-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the member's own file */}
              <img src={previews[i]} alt="" className="size-16 shrink-0 rounded object-cover" />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <label htmlFor={`${formId}-alt-${i}`} className="truncate text-xs text-muted-foreground">Describe {it.file.name} (alt text, optional)</label>
                <Input id={`${formId}-alt-${i}`} value={it.alt} maxLength={200} disabled={busy || it.state === "done"} onChange={(e) => update(i, { alt: e.target.value })} />
                <span role={it.state === "failed" ? "alert" : "status"} className={`text-xs ${it.state === "failed" ? "text-destructive" : "text-muted-foreground"}`}>
                  {it.state === "queued" && "Ready"}
                  {it.state === "uploading" && "Uploading…"}
                  {it.state === "done" && "Uploaded"}
                  {it.state === "failed" && (it.error ?? "Failed")}
                </span>
                {!busy && it.state !== "done" && (
                  <button type="button" className="self-start text-xs underline" onClick={() => setItems((cur) => cur.filter((_, n) => n !== i))}>Remove</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
      <p className="text-xs text-muted-foreground">
        Only photos taken at the event. Respect people who don&apos;t want to be photographed, and don&apos;t post photos of minors without a guardian&apos;s consent. Location data is removed from your photos.
      </p>
      <Button type="submit" disabled={busy} className="self-start">{busy ? "Posting…" : postId ? "Upload photos" : "Post recap"}</Button>
    </form>
  );
}
