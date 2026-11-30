# Link-first sharing and event covers: design and implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Status:** APPROVED 2026-11-30 by the founder: copy fetched covers onto our storage, with the safeguards below. Build part 1 first. The migration (Task 4) still needs separate approval per environment. Branch `feature/link-first-share` from `main` (PR #6 merged).

**Goal:** (1) Sharing starts with only a link field; pressing **Get details** fetches the page and opens the same form prefilled (title, note, dates, location, **cover image**), all editable. (2) A **manual** path starts empty and lets the member **upload a cover**. Both end in one "Submit for review".

**Builds on:** PR #6 (link prefill: `lib/events/preview/*`, `previewLinkForMember`). Branch `feature/link-first-share` should start from `feature/link-prefill` (or from `main` after #6 merges; founder's choice).

## Design calls (mine, for the founder to correct)

1. **Two parts, in order:** Part 1 = flow (no database change, Tasks 6 and 7a). Part 2 = covers (Tasks 1-5, 7b, 8). Each part is shippable alone.
2. **Covers are copied onto our storage** (re-encoded WebP, EXIF stripped, original never stored), never hotlinked. Reasons: hotlinking leaks visitors' IPs to a third party and breaks when the source changes.
3. **No draft storage.** Step 1 returns the processed cover to the browser as a small data URL; the final "Submit" posts it back and the server **re-processes it from scratch** (sniff, sharp re-encode) before storing. No temporary bucket, no orphan files from abandoned forms.
4. **Cover changes after publishing are moderator-only in this version.** Members can set or replace a cover while the event is pending or has changes requested. Letting members change a published event's cover (a reviewed revision with file cleanup) is deferred.
5. **Moderators can remove a cover** at any time (audited). Reporting an event already exists.
6. **Public bucket `event-covers`** with random file names, like `avatars`. Only processed WebP is ever written. Files are deleted when a cover is replaced or removed, and when an event is withdrawn or rejected (through the existing `cleanup_tasks` queue).
7. **Credit line:** a fetched cover shows "Cover image from {hostname of the event link}" on the event page; uploaded covers show nothing. Uploader wording: "Only upload an image you made or have permission to use." (no checkbox).
8. **No cover:** a neutral generated placeholder (title initial on a brand color), never a broken image.
9. **Alt text:** generated as "Cover image for {title}"; no extra field for members in this version.
10. **Sizes:** cover 1200x630 (cropped to fit, centered) and card thumb 480x252. Source limits: fetched image 5 MB, uploaded file 5 MB (the browser shrinks it first, as recap photos do). Allowed: JPEG, PNG, WebP (no GIF, SVG, AVIF). Pixel limit per type as in `lib/media/recap.ts`.

## Safeguards for copied covers (approved with the plan)

1. Credit line and a link back to the organizer's page on every fetched cover.
2. One-click moderator removal that also deletes the file.
3. The legal pages must carry a real takedown contact email before covers go live (already a launch-checklist item; make it a blocker for Part 2).
4. Uploader wording: "Only upload an image you made or have permission to use."
5. Re-encode and shrink; keep no original and no photo metadata.
6. Guidelines gain a rule: a cover may only be used for that event's page, card and share preview, not reused elsewhere.

## Global constraints

- Same fetch rules as `lib/events/preview` (https/443, public addresses only, pinned socket, 3 redirects re-checked, 5 s total, no cookies). Image fetches add: content type must be JPEG/PNG/WebP, 5 MB cap, and the image URL gets the same address checks as the page.
- Authorization server-side (`requireProfile`); Zod validation; no secrets to the browser; RLS on any new table (none planned); migrations versioned, never edit applied ones.
- Remote DB changes (dev, staging, production) each need explicit approval. Staging and production migrations and `pnpm db:storage` are run deliberately by the founder.
- Hidden or deleted content must not appear in any public query. No new dependencies (`sharp` already present).
- WCAG 2.2 AA: step 1 and 2 keyboard-operable, focus moves to the first field of the opened form, status announced politely, preview image has alt text.

## Review focus

- Image URL that is private/loopback, redirects to one, or is huge/endless/decompression bomb: refused without storing.
- A tampered "cover" field on submit (not an image, an SVG, oversized, polyglot, EXIF/GPS inside): rejected or fully re-encoded.
- Page with no image, a broken image, a 1x1 tracking pixel, or a tiny logo: no cover (minimum 200 px short side), form still works.
- Member closes the tab after Get details: nothing left behind in storage.
- Moderator removes a cover: file deleted, event page falls back to the placeholder.
- Withdrawn/rejected event: its cover file is queued for deletion.
- Manual path: no fetch ever happens; link field optional text rules unchanged.
- Double submit, back button, rate-limit message on step 1 keeps typed link.

## File structure

| File | Responsibility |
|---|---|
| `lib/events/preview/fetch.ts` | generalize to `fetchBytes(url, rules, deps?)`; `fetchHtml` becomes a wrapper |
| `lib/events/preview/parse.ts` | add `image?: string` (absolute https URL) |
| `lib/media/cover.ts` | `processCover(input: Buffer)`, sizes, bucket name, public URL helper |
| `db/migrations/0007_*.sql`, `lib/db/schema.ts` | `events.cover_path`, `cover_thumb_path`, `cover_origin` |
| `scripts/setup-storage.ts` | add `event-covers` bucket (public, 1 MB, webp only) |
| `lib/events/service.ts`, `lib/moderation/service.ts` | attach/replace/remove cover; cleanup tasks |
| `lib/events/preview/member.ts` | `getEventDetailsForMember` (preview + processed cover) |
| `app/share/actions.ts` | `getEventDetailsAction`; `shareEventAction` accepts `cover` file |
| `components/site/share-flow.tsx`, `cover-field.tsx` | two-step client flow, cover preview/replace/remove, browser-side shrink |
| `components/site/event-card.tsx`, `app/events/[slug]/page.tsx`, moderation review page, `lib/events/jsonld.ts` | show cover, credit, placeholder, OG image |

## Tasks (test first in every task)

### Task 1: Byte fetcher
`fetchBytes(url: string, rules: { accept: string; types: RegExp; maxBytes: number }, deps?: FetchDeps): Promise<{ ok: true; bytes: Uint8Array; contentType: string; finalUrl: string } | { ok: false; reason: FetchFailure }>`. Move the existing loop here; `fetchHtml` calls it with HTML rules (512 KB). Existing fetch tests must stay green; add: image type accepted, `text/html` refused for image rules, 5 MB cap, redirect to blocked address refused.

### Task 2: Parser finds the cover URL
`parsePreview` returns `image` from `og:image`, `og:image:secure_url`, `twitter:image`, then JSON-LD `image` (string, array, or object with `url`). Resolve relative URLs against the page URL (needs a new `baseUrl` argument); keep only https; ignore data: and javascript:. Tests incl. hostile inputs stay under the timing limit.

### Task 3: Cover processing
`processCover(input: Buffer): Promise<{ ok: true; large: Buffer; thumb: Buffer } | { ok: false; error: "empty" | "too_large" | "bad_type" | "too_small" | "unreadable" }>`. Reuse `sniffImageType` and pixel limits; `rotate()`, `resize(1200, 630, { fit: "cover" })`, WebP q80; thumb 480x252 q75; metadata dropped. Tests with generated fixtures: JPEG with EXIF GPS (gone after), PNG, WebP, SVG text (`bad_type`), truncated JPEG (`unreadable`), 100x100 (`too_small`), pixel-bomb header (`unreadable`).

### Task 4: Database and storage (APPROVAL GATE)
Migration `0007`: `events.cover_path text`, `cover_thumb_path text`, `cover_origin text check (cover_origin in ('link','upload'))`, and a check that all three are null or all set. Drizzle schema updated; no new table. Setup script adds the bucket. Apply to **dev only** after approval; staging/production later by the founder. Integration test: constraint rejects partial cover columns.

### Task 5: Service rules
`setEventCover(actor, eventId, { large, thumb, origin })` (owner while pending/changes requested, or moderator any time), `removeEventCover(actor, eventId)` (owner while pending, or moderator; audited), cleanup tasks for replaced/removed files and for withdrawn/rejected events. Integration tests: owner can set while pending, cannot on published, moderator can; old files queued; withdrawn event queues files; hidden event never returns a cover URL.

### Task 6: Step-1 server action
`getEventDetailsAction(url: string, timezone: string)` returns `{ ok: true; preview: LinkPreview; cover?: { dataUrl: string } } | { ok: false; message: string; keepLink: true }`. One rate-limit unit (`linkPreview`) covers page and image. Image failures never fail the whole call (details still return, no cover). Unit tests with fake deps; integration test for the budget.

### Task 7a: Two-step flow UI
`ShareFlow` client component: step 1 shows only the **Event link** field, **Get details**, and a text button **Enter details myself**. On success it opens the existing form (keyed remount so `defaultValue`s apply) with a note "Details came from the link. Check them before submitting." On failure it opens the form with the link kept and the calm message. Focus moves to the Title field. Remove the old `LinkPrefill` button from the share form. Update `tests/e2e/link-prefill.spec.ts` to the new flow.

### Task 7b: Cover field
`CoverField`: shows the fetched cover or an empty drop area; **Upload**, **Replace**, **Remove**; browser-side shrink to under 1.5 MB before posting; alt text for the preview; works with keyboard. `shareEventAction` reads `cover`, calls `processCover` again on the server, stores via `setEventCover` in the same request as `shareEvent`. E2E: fetched cover appears and is stored; manual upload; tampered cover rejected; no cover works.

### Task 8: Show covers
Event card (thumb, with placeholder), event page (large, credit line when origin is link), moderator review page (cover plus **Remove cover**), JSON-LD `image`, `generateMetadata` Open Graph image (cover when present). Check hidden/withdrawn events never expose a URL.

### Task 9: Docs, verification, review
Add the guideline rule and takedown wording to the guidelines and legal pages (drafts; founder approves). Update `CLAUDE.md` (fetcher may also fetch the image URL; uploads rule covers covers), plan §6 and §14, `docs/context.md`, launch checklist (run `pnpm db:storage` and the migration on staging/production; try real Luma and Meetup covers). Run lint, typecheck, unit, full DB, full E2E, `pnpm build`. Independent read-only security review (image fetch, upload, re-encode, public bucket, cleanup) and an accessibility pass; fix findings test-first.

## Out of scope
Editing a published event's cover by members; alt text field; multiple images; video; auto-refresh of covers from the source; image CDN/transform service.

## Risks
- Third-party image rights: mitigated by credit line, moderator removal, report flow; the founder accepted copying covers in principle (confirm).
- Vercel body size: covers stay under 1.5 MB, below the 6 MB Server Action limit.
- Storage cost: ~100 KB per event; small.
- Some sites block our fetch (Facebook): the form still opens with the link kept.
