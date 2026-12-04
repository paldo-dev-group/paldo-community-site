# UI redesign, Slice 2: Events list and event details

Status: approved by the founder 2026-12-04 (drawer + full page, navy drawer, Upcoming/Past pills + search + format dropdown, branch).
Figma frames: Events 958:549 (list), Desktop - 10 969:3706 (event details drawer). Builds on Slice 1
(`2026-12-04-ui-redesign-slice-1-design.md`).

## Intent

Make the Events list and event details follow the founder's design while keeping every existing feature
(attendance, recaps and photos, reports, calendar, outbound link, status banners, structured data).

## Decisions (founder)

- Details open in a **drawer over the list** on a click (soft navigation), and the **full page** stays for
  shared links and refreshes. Both render one shared component.
- Drawer is **navy** (Figma's light purple fails WCAG AA with white/yellow text).
- List filter row: **Upcoming / Past pills** (design pill style), **white search box with magnifier** on the right,
  **format dropdown** kept beside it. No Luma/source filter.

## Calls (mine)

- No "By <organizer>" line: there is no organizer field.
- Attendance keeps its "Going / Not going" buttons in the attendance section (no separate "mark as attending" button).
- Icons from `lucide-react` (already installed). No new dependencies.
- The member profile drawer (Desktop - 11) is out of scope (profile slice).

## Design

- **Routing:** root layout gets a `drawer` parallel slot. `app/@drawer/(.)events/[slug]/page.tsx` intercepts soft
  navigation to `/events/<slug>` from any page (cards on `/` and `/events`). `app/@drawer/default.tsx`,
  `app/@drawer/page.tsx` and `app/@drawer/[...catchAll]/page.tsx` return null so the drawer closes on other navigations
  and never shows on a hard load. Request-dependent work stays inside `<Suspense>` (Cache Components).
- **Drawer shell:** client component using native `<dialog>` + `showModal()` (focus trap, Escape, inert background),
  right side, 597px wide on `md+`, full screen below. Title bar "Event details" (indigo top bar) and a close button.
  Closing (X, Escape, backdrop click) calls `router.back()`.
- **Shared content** (`EventSummary`): cover, yellow title (line-through when cancelled), badges, "Shared by",
  date/time/timezone with a calendar icon, location with a pin icon, "About event" (note), outbound "Open event page"
  button, "Add to calendar" link (public events), attendance section.
- **Attendance:** heading "N members of this community are coming" (guests: count + sign-in prompt; names never shown to
  guests); Going / Not going buttons unchanged; going list shows avatar + name rows as in Figma; not-going list stays.
- **Drawer extra:** "See recaps & photos" link to the full page (a normal link, so it does a hard navigation).
- **Full page:** status banners, the shared content, notice, recaps section, JSON-LD and metadata, all unchanged in behavior.
- **List page:** h1 "Events", pills row with `aria-current`, search form (`role="search"`, label kept for screen readers,
  icon submit button named "Search"), format select, two-column card grid, empty state, calendar feed link.

## Constraints

CLAUDE.md rules: WCAG 2.2 AA, visible focus, Server Components by default, server-side visibility (the drawer uses the same
`getEventBySlug(slug, viewer)` as the page), attendee names only for signed-in members. PR targets `staging` after PR #13.
