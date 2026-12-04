# UI redesign, Slice 1: theme, shared pieces, landing page

Status: approved by the founder 2026-12-04 (scope, branch, contrast change).
Source design: Figma file "Portfolio", canvas "Paldo Dev Community Site" (node 915:246).
Frames used: Dashboard 944:265 (landing), Header 944:266, Footer 969:2771.

## Intent

The founder designed the whole site in Figma and wants the live site to follow it. The landing page
is the reference. This slice restyles the foundations and the landing page; later slices restyle the
remaining pages one at a time (Events list/detail, My events/moderation/share form, profile/settings).

## Goals

- One dark theme driven by tokens in `app/globals.css`, so later slices only consume tokens.
- Header, footer, event card and landing page match the Figma frames at desktop width, and degrade to a
  single column on mobile.

## Non-goals / anti-goals

- No light mode. No new routes. No data, auth, permission or schema changes.
- No "Luma" / "Toggle Menu" source-filter pills (new behavior; not approved).
- No Dashboard-as-a-page or Paldo Gang page (new features).
- No new npm dependencies. Fonts load through `next/font/google` (part of Next.js).
- Do not restyle other pages' layout in this slice. They inherit colors and shared components only.

## Tokens (founder's palette)

| Name | Hex | Use |
|---|---|---|
| dark-blue | `#101225` | background |
| blue | `#6366F1` | logo, accents, focus ring, fills that carry no small text |
| yellow | `#FBBF24` | event titles |
| light-blue | `#A5B4FC` | secondary text, role label |
| white | `#F8FAFC` | text |

Accessibility calls (approved): filled buttons and pills that hold text use `#4F46E5` (about 6:1 with
`#F8FAFC`), because `#6366F1` is about 4.4:1, below WCAG AA 4.5:1. The Figma gray `#767676` role label
becomes light-blue. Footer gray `#848484` on `#101225` is about 4.9:1 and stays.

## Fonts

Righteous for the "PDG" logo, Roboto for body and headings, Poppins in the footer only (as in the
Figma footer). Inter in the Figma header role label is replaced by Roboto (my call, fewer fonts).

## Approaches considered

1. Theme first, then screen by screen (chosen).
2. Rebuild each page from Figma output (hardcodes values, ignores shadcn components): rejected.
3. Everything in one change (unreviewable, risky for moderation/forms): rejected.

## Design

- **Container:** `max-w-[1440px]` with `px-4 md:px-16` (Figma: 1440 wide, 64px side margins, so 1312px of content) in the layout,
  header and footer. Only the landing page uses the full width: every other page `<main>` now carries
  `mx-auto w-full max-w-3xl` (prose pages cap their children at `max-w-prose`), so their layout is unchanged.
- **Header:** logo "PDG" (Righteous, indigo), an "Events" text link, then on the right a "+ Event" button
  (links to `/share`) and a user chip: avatar, display name, role label, chevron. The chip opens a native
  `<details>` menu with My events, Profile, Members (admin), Review and Share queue (moderator, with counts),
  Sign out. Signed out: a "Sign in" button instead of "+ Event" and the chip.
- **Footer:** big "PDG", "Paldo Developers Group", the one-line tagline from Figma, and links on the right:
  Community guidelines, Privacy notice, Calendar feed (kept; not in Figma, but existing behavior).
- **Event card:** horizontal. Cover on the left (about 30% width), amber title, then date/time/timezone,
  location, "shared by". Border 1px light, radius 6px, navy background. Cancelled, format and Paldo badges stay.
  Stacks vertically below `sm`.
- **Landing page:** no hero. Heading "Upcoming Events", then a two-column grid (one column below `md`) of the
  next six upcoming events, with the existing empty state. "Browse all" becomes a link after the grid.

## Constraints

- Project rules in `CLAUDE.md`: WCAG 2.2 AA, visible focus, Server Components by default, Cache Components
  (request-dependent work stays inside `<Suspense>`), mobile-first.
- PR targets `staging`.

## Left to the builder

Exact spacing values (read the Figma frames), the chevron icon (inline SVG), the avatar fallback when the
profile has no photo.
