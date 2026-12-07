# CLAUDE.md — Paldo Developers Group Site

Community site where members share tech events by link, mark Going / Not going, post photo recaps, and keep a profile. Moderators approve events and post them to the Paldo Events WhatsApp group via a manual one-click share.

## Read first

- `docs/product-plan.md` — approved plan (v1.2). Source of truth for scope, data model, and acceptance tests.
- `docs/context.md` — current state, decisions, handoff. **Update it before ending any session.**
- Global workflow: `/Users/MAC/Projects/PERSONAL/Werald AI Vault/04 Workflows/Global-Development-Workflow.md`. If it cannot be read, stop before implementing and tell the user.

## Workflow rules

- Plan, get explicit approval, then implement. Approval covers only the stated scope.
- Work one slice at a time (plan §3). Do not start a later slice without approval.
- Separate explicit approval is required for: new dependencies, commits, pushes, PRs, deployments, remote database changes, production access, destructive operations, and scope expansion.
- Never invent product decisions. Pending decisions are in plan §17; ask rather than assume.
- Never claim a check passed unless it ran and succeeded. Report skipped checks and why.
- Auth, database, permission, upload, and security changes need a separate read-only review before they are called done.

## Stack (plan §12)

Next.js App Router + TypeScript · Tailwind + shadcn/ui · React Hook Form + Zod · Supabase Auth (Google, GitHub via `@supabase/ssr`), Postgres, Storage · Server Actions · Vitest + Playwright. Single Next.js app, no monorepo, no background worker in v1. ORM is Drizzle (approved, D3).

Next.js, Supabase, and Vercel APIs change often: read the current official docs before writing code against them.

## Architecture rules (non-negotiable)

- **Authorization is server-side.** Every Server Action and route handler checks auth and role itself. `proxy.ts`/middleware is for redirects only, never an auth boundary. Verify users with `getUser()`/`getClaims()`, never `getSession()`.
- **One data path.** All DB access goes through the server-side data layer in `lib/`. RLS is enabled with no permissive policies on every exposed table. Never expose secret/service keys to the browser. A test must prove the public key reads nothing.
- **Validate everything with Zod on the server**, using shared schemas.
- **Event edits:** material fields (link, title, start/end, format, location) on a published event by a non-trusted member create a pending revision; the live version is unchanged until a moderator approves.
- **Publishing and announcement-job creation share one transaction.** Idempotency keys: `NEW_EVENT:{event}:{destination}`, `UPDATE:{event}:{destination}:{revision}`, `CANCELLED:{event}:{destination}`. Editing never re-sends a new-event announcement.
- **Moderators decide announcements.** Approving an event always publishes it and creates the announcement job (owner, 2026-12-04); a dialog after Approve offers Open WhatsApp / I posted it / Later. Message text is server-generated from templates and links to the Paldo event page. Members never supply message text or choose destinations, and there is no "suggest announcing" option.
- **Uploads** (avatars, recap photos, event covers): validate by file signature, enforce size/count limits, re-encode server-side, strip all EXIF/GPS, keep in a private staging bucket until processed. Deleting content deletes its files.
- **Social link detection** is server-side on the parsed hostname (exact, `www.`, or approved subdomain). Never substring matching. HTTPS only; reject `javascript:`/`data:`.
- **Privacy:** attendee names are visible only to signed-in members (guests see counts). Profiles are members-only unless the member opts in to public (pending D12). The Paldo Gang directory (`/members`, `lib/profiles/queries.ts` `listDirectory`) lists active members with `listed_in_directory` (default true, opt out in Edit profile); guests additionally need `visibility='public'`. The directory shows name, photo, role/headline and platform icons only, and its search must keep escaping LIKE wildcards and stripping control characters.
- **Only `lib/events/preview/` may fetch a user-submitted URL**, and only for the share form's "Fill from link" prefill (approved 2026-11-30): https and port 443 only, every resolved address public, connect to the checked address, max 3 redirects each re-checked, 5 s, 512 KB, HTML only, rate-limited per member, nothing stored. The same module may also fetch the cover image address found on that page (same rules, JPEG/PNG/WebP, 5 MB), re-encode it, and nothing is stored until the member submits. Any other fetch of a user URL is forbidden. The outbound `/go` redirect only uses the stored URL.
- **Time:** store UTC plus an IANA timezone (default `Asia/Manila`); always display the timezone. Past/upcoming is derived from timestamps, not stored.
- **No WhatsApp bot** (WAHA, Baileys, whatsapp-web.js) in v1. Never require members to connect personal WhatsApp accounts. Never send staging/test messages to the production group.
- Hidden or deleted content must be excluded from every public and member query.

## Code conventions

- TypeScript strict; no `any` without a comment explaining why.
- Server Components by default; add `'use client'` only for interactivity.
- **UI follows the owner's Figma** (file `izJUhtsKgBHOqUvzutLVJc`, canvas 915:246; palette `#101225`, `#6366F1`, `#FBBF24`, `#A5B4FC`, `#F8FAFC`). Build it slice by slice and ask before each. Filled buttons use `#4F46E5` for contrast. Use the shared tokens in `app/globals.css`, `ListControls` for pills + search, and `ActionDialog` for icon-button confirmations.
- **Drawers:** event details, share and member profile are intercepting routes in the root `app/@drawer` slot, rendered by the client `components/site/drawer.tsx` (native `<dialog>`; slides in and out; no animation under reduced motion). Each has a full page that shares the same component for shared links and refreshes. Keep the two in sync.
- **Cache Components is ON** (`cacheComponents: true`, Next 16). Reading `cookies()`, `headers()`, `params`, or `searchParams` (and therefore auth) outside `<Suspense>` fails prerendering. Pattern: keep the page a static shell and put the request-dependent part in an async component wrapped in `<Suspense>`. Never read runtime data inside `'use cache'`; pass it as arguments. `AGENTS.md` says to read `node_modules/next/dist/docs/` before writing Next code.
- Domain logic in `lib/<area>/` (events, attendance, recaps, profiles, media, announcements, moderation, validation, db); route files stay thin.
- Status transitions go through one domain function per entity; no ad-hoc status updates.
- Migrations are versioned files; never edit an applied migration.
- Never commit secrets. `.env.example` lists names only. Staging and production use separate Supabase projects and OAuth apps.
- UI: mobile-first, WCAG 2.2 AA, visible focus, alt text for photos, form errors announced. Brand colors/fonts in plan §14 are suggestions, not confirmed brand.

## Verification

Scripts: `pnpm typecheck`, `pnpm lint`, `pnpm test` (unit, offline), `pnpm test:db` (integration against the DEV Supabase project; creates and removes its own rows; refuses unless `APP_ENV=development`), `pnpm test:e2e` (Playwright). If port 3000 is taken, run Playwright on another port **and set `NEXT_PUBLIC_APP_URL` to that address**, or the same-origin check in `/api/recap-photos` refuses every upload (looks like "You can't add to this post"). If new CSS does not show up in dev, clear `.next/dev`. Pick the checks that fit the change. Acceptance scenarios are in plan §16. Never run destructive checks against production.

## Git

- **Release flow (set 2026-11-30):** feature branch → PR into `staging` → test on the staging site (own Vercel project, staging Supabase) → one PR `staging` → `main` for production. New PRs target `staging`, never `main` directly. Apply migrations to the staging database before testing, and to production before merging into `main`.

Branches, commits, pushes and PRs each need user approval. Never work directly on `main` or `staging`. Do not stack PRs on unmerged feature branches. Migrations so far: 0000 to 0010 (0009 adds `profiles.profession` and `listed_in_directory`, 0010 adds `events.organizer`; both on dev and staging, not production). Production migrations and storage setup are a launch task needing approval.
