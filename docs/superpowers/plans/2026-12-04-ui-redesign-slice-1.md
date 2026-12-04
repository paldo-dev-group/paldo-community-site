# UI Redesign Slice 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply the founder's Figma design (theme, header, footer, event card, landing page) to the live site as one dark theme driven by tokens.

**Architecture:** Palette and fonts become CSS tokens in `app/globals.css`, mapped onto the existing shadcn variables so every page inherits them. Shared components (`ui/button`, `ui/badge`, `site/header`, `site/footer`, `site/event-card`) are restyled in place; the landing page is rewritten to the Figma Dashboard frame. No data, auth or schema changes.

**Tech Stack:** Next.js 16 (Cache Components), Tailwind 4, shadcn base-nova (`@base-ui/react`), `next/font/google`, Playwright, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-04-ui-redesign-slice-1-design.md`

## Global Constraints

- Palette: dark-blue `#101225`, blue `#6366F1`, yellow `#FBBF24`, light-blue `#A5B4FC`, white `#F8FAFC`.
- Filled controls that hold text use `#4F46E5` (WCAG AA); `#6366F1` only for logo, accents, focus ring.
- Dark theme only. No new npm dependencies. No new routes. No data/auth/schema changes.
- Fonts: Righteous (logo), Roboto (body/headings), Poppins (footer only).
- WCAG 2.2 AA, visible focus, mobile-first, Server Components by default, request-dependent work inside `<Suspense>`.
- Branch `feature/ui-redesign-theme` (from `staging`). PR targets `staging`. Commits, pushes and PRs each need the founder's explicit approval; do not run commit steps without it.

## Review Focus

- Guest header: the link named "Sign in" must still exist (e2e `profile-attendance.spec.ts:104`).
- Footer `nav` named "Footer" keeps links "Community guidelines" and "Privacy notice" (e2e `discovery.spec.ts:86,90`) and the "Skip to content" link stays first in tab order (`discovery.spec.ts:159`).
- Event card link accessible name still contains the event title (`events.spec.ts:64`, `profile-attendance.spec.ts:120`).
- Long titles, no cover, cancelled events, and an empty upcoming list must not break the card/grid layout.
- User menu: signed-in moderator counts show; keyboard can open/close it with Enter/Space/Escape; viewport 375px has no horizontal scroll.

---

### Task 1: Theme tokens, fonts, container

**Files:**
- Modify: `app/globals.css`
- Modify: `app/layout.tsx`

**Interfaces:**
- Produces: CSS variables `--background #101225`, `--foreground #F8FAFC`, `--primary #4F46E5`, `--primary-foreground #F8FAFC`, `--brand #6366F1`, `--highlight #FBBF24`, `--soft #A5B4FC`, `--ring #6366F1`, `--card #101225`, `--border` = white at low opacity for dividers; Tailwind colors `bg-brand`, `text-brand`, `text-highlight`, `text-soft` via `@theme inline`; font variables `--font-sans` (Roboto), `--font-logo` (Righteous), `--font-footer` (Poppins) and utilities `font-logo`, `font-footer`.
- Produces: layout wrapper `max-w-[1312px] px-4 md:px-16` for header, main, footer.

- [ ] **Step 1: Baseline.** Run `pnpm typecheck && pnpm lint && pnpm test`. Expected: all pass (record the result; any pre-existing failure is reported, not fixed).
- [ ] **Step 2: Tokens.** In `globals.css` make `:root` the dark palette above (remove the light/`.dark` split; keep the `dark` custom variant harmless). Map `--secondary`, `--muted`, `--accent`, `--popover`, `--input` to navy-derived tones (navy lightened ~8% for muted/secondary, `--muted-foreground` = `#A5B4FC`). Keep `--destructive` readable on navy. Add `--brand`, `--highlight`, `--soft` and expose them in `@theme inline`.
- [ ] **Step 3: Fonts.** In `layout.tsx` replace Geist with `Roboto`, `Righteous` (weight 400), `Poppins` (weight 400) from `next/font/google`, each with a CSS variable; set `html` className accordingly and `font-sans` → Roboto.
- [ ] **Step 4: Container.** In `layout.tsx` change `max-w-3xl px-4 py-6` to `max-w-[1312px] px-4 py-6 md:px-16`.
- [ ] **Step 5: Verify.** `pnpm typecheck && pnpm lint && pnpm build`. Expected: pass. Run `pnpm dev`, open `/events` and `/sign-in`: dark navy background, readable text, no light flashes.
- [ ] **Step 6: Commit (ask first).** `git add app/globals.css app/layout.tsx` · "Theme: dark palette tokens, fonts, wider container".

### Task 2: Button, badge and input restyle

**Files:**
- Modify: `components/ui/button.tsx`, `components/ui/badge.tsx`, `components/ui/input.tsx`, `components/ui/textarea.tsx`

**Interfaces:**
- Consumes: Task 1 tokens.
- Produces: unchanged exports `Button`, `buttonVariants`, `Badge`, `Input`, `Textarea` and unchanged variant/size names, so no call site changes.

- [ ] **Step 1: Button.** `default` variant: `bg-primary text-primary-foreground hover:bg-primary/90`; base radius `rounded-[10px]`; size `default` becomes `h-10 px-5 text-base`, `sm` stays compact (`h-8`). `outline`: 1px `border-soft/40`, transparent background, hover `bg-muted`. Focus ring uses `--ring`.
- [ ] **Step 2: Badge.** `default` (Paldo) `bg-primary`; `secondary` `bg-muted text-soft`; keep `destructive` and `outline`.
- [ ] **Step 3: Inputs.** Navy background, `border-soft/40`, placeholder `text-muted-foreground`, visible focus ring.
- [ ] **Step 4: Verify.** `pnpm typecheck && pnpm lint`. In the browser check `/sign-in`, `/share` (signed in) for contrast and focus visibility; text on `bg-primary` must be `#F8FAFC` (6:1).
- [ ] **Step 5: Commit (ask first)** · "UI primitives: restyle button, badge, inputs to the new theme".

### Task 3: Header with user menu

**Files:**
- Modify: `components/site/header.tsx`
- Create: `components/site/user-menu.tsx`

**Interfaces:**
- Consumes: `getCurrentProfile`, `hasRole`, `pendingReviewCount`, `pendingJobCount`, `signOut`, `Avatar` (existing).
- Produces: `export function UserMenu({ profile, reviews, jobs }: { profile: Profile; reviews: number; jobs: number })` (Server Component using native `<details>`/`<summary>`; `Profile` is the type returned by `getCurrentProfile()` non-null).

- [ ] **Step 1: Header shell.** `SiteHeader`: container `max-w-[1312px] px-4 md:px-16`, no bottom border; logo link "PDG" (`font-logo text-brand`, about `text-4xl md:text-5xl`, `aria-label="Paldo Developers Group, home"`); `<nav aria-label="Main">` with an "Events" link; right side holds `AuthNav` inside `<Suspense fallback={null}>`.
- [ ] **Step 2: Guest state.** `AuthNav` signed out: a link "Sign in" styled with `buttonVariants()`.
- [ ] **Step 3: Signed-in state.** "+ Event" link to `/share` (`buttonVariants()`), then `UserMenu`: `<summary>` shows `Avatar` (size 43), display name (semibold, 14px), role label in `text-soft` (Member / Moderator / Administrator from `profile.role`), chevron SVG; 0.5px `border-soft/60`, `rounded-md`, `px-2.5 py-1.5`. The panel (absolutely positioned, `right-0`, navy, bordered, `z-20`) lists My events, Profile, Members (admin only), Review (n) and Share queue (n) (moderator only, keep the `aria-label="{n} waiting"` spans), and a `signOut` form button. Escape-to-close and outside click are optional; native `<details>` keyboard behavior (Enter/Space) must work.
- [ ] **Step 4: Verify.** Typecheck, lint. Browser at 1440px against Figma Header frame 944:266 (screenshot side by side), at 375px (no horizontal scroll, logo and buttons fit), keyboard: Tab to the chip, Enter opens, links reachable, Tab order sane.
- [ ] **Step 5: Commit (ask first)** · "Header: PDG logo, + Event button, user menu".

### Task 4: Footer

**Files:**
- Modify: `components/site/footer.tsx`

**Interfaces:**
- Consumes: Task 1 tokens and `font-logo`, `font-footer`.
- Produces: `SiteFooter()` with `<nav aria-label="Footer">` containing links named exactly "Community guidelines", "Privacy notice", "Calendar feed".

- [ ] **Step 1: Build to Figma frame 969:2771.** Left: "PDG" (`font-logo text-brand text-7xl md:text-8xl`), "Paldo Developers Group" (white, 15px, `font-footer`), tagline "A community push forward the initiative to make all the people in tech space reach their goal in life." (`#848484`, 12px, `max-w-[204px]`). Right (bottom-aligned on `md`, stacked on mobile): the three links in `#848484` 16px, hover underline, visible focus.
- [ ] **Step 2: Verify.** Typecheck, lint; compare to the Figma footer at 1440px and check 375px.
- [ ] **Step 3: Commit (ask first)** · "Footer: PDG footer from the design".

### Task 5: Event card and landing page

**Files:**
- Modify: `components/site/event-card.tsx`, `components/site/event-cover.tsx`, `app/page.tsx`
- Create: `tests/e2e/landing.spec.ts`

**Interfaces:**
- Consumes: `PublicEvent`, `formatEventWhen`, `hostnameOf`, `FORMAT_LABEL`, `listPublicEvents` (all existing, unchanged).
- Produces: `EventCard({ event, headingLevel })` and `EmptyState({ title, children })` keep their current signatures. `EventCover` gains an optional prop `fill?: boolean` (when true it fills its parent's height instead of using the 1200/630 aspect box, for the horizontal card).

- [ ] **Step 1: Write the failing e2e** `tests/e2e/landing.spec.ts`: as a guest, `/` has `h1` or `h2` named "Upcoming Events"; has no heading "Tech events from the Paldo community"; header link "Sign in" visible; footer nav "Footer" contains "Privacy notice". Run `pnpm test:e2e tests/e2e/landing.spec.ts`. Expected: FAIL on the heading.
- [ ] **Step 2: Card.** Link wraps a flex row (`sm:flex-row`, column below `sm`): cover on the left (`sm:w-[31%]`, `EventCover fill`, light placeholder tone as in Figma), content on the right with `p-3 sm:p-2.5`: title `text-xl font-medium text-highlight` (line-through when cancelled, `line-clamp-2`), badges row, then three `text-sm text-foreground` lines: date/time/timezone, location (· host), "shared by {name}". Card: `rounded-md border border-foreground/90 bg-background`, hover `bg-muted/40`, visible focus outline. Keep the cover decorative.
- [ ] **Step 3: Landing page.** Replace the hero with `<section aria-labelledby="upcoming">`: `<h1 id="upcoming">Upcoming Events</h1>` (white, 24px semibold), then `<ul className="grid gap-4 md:grid-cols-2">` of `EventCard headingLevel={2}`; below it a "Browse all events" link to `/events` (`buttonVariants({ variant: "outline" })`). Keep `Suspense` + `await connection()` structure and the `EmptyState`.
- [ ] **Step 4: Run e2e** `pnpm test:e2e tests/e2e/landing.spec.ts`. Expected: PASS.
- [ ] **Step 5: Visual check.** Compare to Figma Dashboard frame 944:265 at 1440px; check long title, event without cover, cancelled event, empty state, and 375px.
- [ ] **Step 6: Commit (ask first)** · "Landing page and event card from the design".

### Task 6: Regression check and handoff

**Files:**
- Modify: `docs/context.md` (add a short "UI redesign" entry), existing e2e specs only if a real, intended text change broke them.

- [ ] **Step 1:** `pnpm typecheck && pnpm lint && pnpm test && pnpm build`. Expected: all pass.
- [ ] **Step 2:** `pnpm test:e2e` (needs `.env.local` for the DEV Supabase project; refuses unless `APP_ENV=development`). Expected: all specs pass; if the environment is unavailable, report as not run with the reason.
- [ ] **Step 3: Self-review** the diff against the spec and the Review Focus list; read-only review is not required (no auth/DB/permission/upload/security change).
- [ ] **Step 4: Handoff.** Update `docs/context.md` with what shipped, that other pages only inherit colors, and the backlog: Events list/detail, My events/moderation/share form, profile/settings, Luma source-filter pills (needs a decision), Dashboard/Paldo Gang pages (new features).
- [ ] **Step 5: Push and PR (ask first)** into `staging`.
