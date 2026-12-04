# UI Redesign Slice 2 (Events) Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Events list and event details follow the Figma design: pills + search list, details in a drawer over the list, same content on the full page.

**Architecture:** A root `@drawer` parallel slot with an intercepted `(.)events/[slug]` route renders a client `<dialog>` shell around a shared Server Component `EventSummary`; the full page renders the same component plus recaps. The list page is restyled in place.

**Tech Stack:** Next.js 16 (Cache Components, parallel + intercepting routes), Tailwind 4, `lucide-react`, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-04-ui-redesign-slice-2-events-design.md`

## Global Constraints

- No new dependencies, no data/auth/schema changes. Visibility through `getEventBySlug(slug, viewer)` only.
- Attendee names only for signed-in members; guests see the count.
- Keep accessible names used by existing e2e: link "Add to calendar", buttons "Going" / "Not going" with `aria-pressed`, event heading = title, "Asia/Manila" text visible.
- Commits/push/PR need the founder's approval. E2E runs on port 3100 via `.superpowers/pw-3100.config.ts`.

## Review Focus

- Back button and Escape close the drawer and return to the list URL; a hard load of `/events/<slug>` never shows the drawer.
- Going/Not going inside the drawer refreshes the drawer without leaving it.
- Drawer from a cancelled or unknown event: no crash (notFound handled inside the drawer).
- Keyboard: focus moves into the dialog on open and back to the page on close; X button has a name.
- 375px: drawer full screen, no horizontal scroll; list filter row wraps.

---

### Task 1: Failing e2e for list and drawer

**Files:** Create `tests/e2e/events-drawer.spec.ts`

- [ ] Tests (guest unless noted), each inserting its own `E2E Drawer` events and cleaning up:
  1. `/events` has h1 "Events", links "Upcoming" (`aria-current="page"`) and "Past", a search box labelled "Search events" and a button "Search".
  2. Clicking a card on `/events` opens `getByRole("dialog", { name: "Event details" })` containing heading = title and "Asia/Manila"; URL matches `/events/<slug>`; Escape closes the dialog and URL is `/events`.
  3. Open drawer, `page.goBack()` closes it (dialog count 0, URL `/events`).
  4. `page.goto("/events/<slug>")` shows heading = title, link "Add to calendar", and no dialog.
  5. Member: open drawer from `/events`, click "Going"; dialog still visible, "Going" has `aria-pressed="true"`, text "1 member of this community is coming" visible.
  6. Guest drawer shows the count line and no attendee names.
- [ ] Run; expected FAIL (no dialog, no pills).

### Task 2: Shared EventSummary + restyled attendance + full page

**Files:** Create `app/events/[slug]/event-summary.tsx`; modify `app/events/[slug]/page.tsx`, `app/events/[slug]/attendance.tsx`; add `comingLabel(n: number): string` to `lib/events/present.ts` with a unit test in `tests/unit` ("0 members of this community are coming", "1 member of this community is coming", "27 members of this community are coming").

- `EventSummary({ event, viewer, headingLevel })`, `event` = non-null return of `getEventBySlug`. Renders the spec's shared content (cover only when `coverPath`, credit caption kept).
- Full page: banners, JSON-LD, `EventSummary headingLevel={1}`, `Notice`, `RecapSection`.

### Task 3: Drawer routing and shell

**Files:** Modify `app/layout.tsx` (accept `drawer` slot); create `app/@drawer/default.tsx`, `app/@drawer/page.tsx`, `app/@drawer/[...catchAll]/page.tsx` (all `return null`), `app/@drawer/(.)events/[slug]/page.tsx`, `components/site/drawer.tsx` (`'use client'`, `Drawer({ title, children })`).

- Drawer: `<dialog aria-labelledby>` opened with `showModal()` on mount; `cancel` → `preventDefault` + `router.back()`; X button `aria-label="Close"`; backdrop click → `router.back()`; panel `ml-auto h-dvh w-full md:w-[597px] bg-popover`, indigo top bar.
- Intercepted page: `Drawer title="Event details"` wrapping a Suspense'd loader (profile + `getEventBySlug`) → `EventSummary headingLevel={2}` + "See recaps & photos" `<a>` to the full page; unknown event → "Event not found".

### Task 4: Events list restyle

**Files:** Modify `app/events/page.tsx`.

- h1 "Events" + pills (Upcoming/Past links, active `bg-primary`, `aria-current`) left; search form right: white input, lucide `Search` icon submit `aria-label="Search"`, format select. Grid `grid gap-4 md:grid-cols-2`. Calendar feed line kept.

### Task 5: Verify and hand off

- [ ] `pnpm typecheck && pnpm lint && pnpm test && pnpm build` pass.
- [ ] New spec passes; full e2e on :3100 (2 known recaps failures excepted, reported).
- [ ] Screenshots at 1440 (list, drawer) and 375 compared with frames 958:549 and 969:3706.
- [ ] Read-only reviewer on the branch diff; fix medium+ findings with a failing test first.
- [ ] Update `docs/context.md`; ask before commit/push/PR.
