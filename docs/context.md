# Project Context — Paldo Developers Group Site

Handoff note for humans and AI tools. Keep it short and current; record only verified progress.

## What this is

A community website for the Paldo Developers Group (Philippines). Members share tech events by pasting a link (plus title and date), mark **Going / Not going** to see who from the community is attending, and post **recaps with photos** afterwards. Every member has a **profile** with an avatar and auto-detected social links. Moderators approve events and post them to the Paldo Events WhatsApp group with a one-click manual share.

Full plan: [`product-plan.md`](./product-plan.md) (v1.2, proposed).

## Current state (2026-11-29)

- **Code (Slice 1 in progress, branch `slice-1`, nothing committed):**
  - Step 1 scaffold done (Next 16.4 with Cache Components, Tailwind 4, shadcn base-nova, Drizzle, Vitest, Playwright).
  - Step 3 done: 7 tables + deny-all RLS + revoked anon/authenticated grants applied to the **dev** Supabase project (remote, `.env.local`, git-ignored).
  - Step 4 done in code: Google/GitHub sign-in action, `/auth/callback`, onboarding (username + guidelines), `lib/auth/session.ts` (`requireProfile`, `requireRole`), `proxy.ts` (redirects only). 26 unit tests, lint and typecheck pass. **Not yet verified: a real login** — needs Google/GitHub providers enabled in Supabase and redirect URL `http://localhost:3000/auth/callback`.
  - Login verified end to end (profile `weraldco` created, role member). Two fixes were needed: `cookies.encode: "tokens-only"` (HTTP 431 from oversized auth cookies) and `await connection()` in `createSupabaseServerClient` (Cache Components rejects Supabase's `Date.now()` during prerender).
  - Step 5 done in code: `lib/events/` (url, time, transitions, slug, duplicates, service), `lib/validation/event.ts`, `lib/audit/log.ts`, `lib/auth/roles.ts`. 69 unit tests pass. **The service functions (share, withdraw, edit with pending revisions, expire) are not yet exercised against the database; that is step 9.**
  - Steps 6 and 7 done in code (`lib/moderation/service.ts`, `lib/announcements/{service,template,keys}.ts`): approve (with announce now / digest / none), request changes, reject, unpublish/restore, cancel, approve/reject revisions, direct publish, share-queue mark-posted/skip, auto-skip of stale jobs. Approval and its announcement job are one transaction; unique keys prevent duplicates. `digest` is recorded but creates no job until the digest feature exists.
  - **Verified against the dev DB:** `pnpm test:db` (34 integration tests: lifecycle, double/concurrent approval, self-approval rule, revisions, cancel/unpublish, permissions, audit trail, anon key locked out of all 7 tables) and `pnpm test` (77 unit tests). Tests create and delete their own users/destination (`APP_ENV=it-*`), and refuse to run unless `APP_ENV` is `development`. The tests found and we fixed one bug (revision numbers after a rejected revision).
  - Dev DB seeded with one destination "Paldo Events (test group)" via `pnpm db:seed` (refuses production).
  - Step 8 UI done in code: header/nav, home, `/events` (search, format, upcoming/past), `/events/[slug]`, `/events/[slug]/go` (redirect to the stored URL only + daily aggregate click count in new table `event_link_clicks`, migration 0002 applied to dev), `/share`, `/my-events` (+ edit, withdraw, cancel), `/moderation` (approve with announcement choice, request changes, reject, approve/reject edits, unpublish/restore/cancel), `/moderation/share-queue` (WhatsApp link, mark posted, skip). Every server action re-checks auth/role itself. `pnpm build` passes (all routes prerender as static shell + streamed content).
  - Verified: 82 unit + 39 DB integration tests; smoke test on the running dev server (guards redirect signed-out visitors, list/detail/`/go` work). A smoke test caught a real bug (Date param in the upcoming/past query) that now has an integration test. **Not yet verified in a browser while signed in** (share form, review queue, share queue UI) — that is the Playwright/E2E work in step 9 or a manual walkthrough.
  - Known gaps: no Open Graph image file yet (page metadata only); `/events/<unknown>` returns HTTP 200 with the not-found page (streaming limitation); the plan §17 table still lists D8–D12 as Pending.
  - Step 9: Playwright E2E (3 specs: guest/member guards, share -> review -> publish -> `/go` -> share queue, request changes -> edit -> resubmit) pass against the dev DB/local server (`pnpm test:e2e`; throwaway `@paldo.test` users created via the Supabase admin API and cleaned up). Real Google/GitHub login is not automated.
  - **Independent read-only security review done (2026-11-29). No critical issues; fixes NOT yet applied, awaiting approval.** Confirmed in code: (H1) approval is not bound to the content the moderator saw — sharer can change the link of a pending event before approval; fix = compare `updatedAt` under the row lock. (M1) a non-trusted member's `note` edit on a published event skips review and can reach update announcement text. (M2) `revision_pending` returns an error after already writing note/attribution (no rollback). (M3) a direct edit leaves a stale pending revision that can later overwrite it. Lower: suspended users' events stay public (L1), `/go` has no bot/rate limiting (L2), no limits on direct publishers/withdraw/edit (L3), display name not sanitized (L4), `NEXT_PUBLIC_APP_URL`/`APP_ENV` should be mandatory in production (L5/L6), test/seed guards check only the `APP_ENV` string (L7), `approveRevision` skips the future-start check (L8). To confirm in Supabase dashboard: anonymous sign-in and email sign-up are off.
  - **Fixed 2026-11-29 (H1, M1, M2, M3), each with an integration test:** approval is refused (`conflict`) if the event changed after the moderator opened it (hidden `version` = `updatedAt`, checked under the row lock); `note` is now a reviewed field (member note changes become pending revisions, diff shown on the review page); a refused edit (`revision_pending`) writes nothing; a direct edit supersedes any waiting member revision, and a non-owner direct edit no longer overwrites the sharer's attribution/announce preferences. After the fixes: 82 unit, 43 DB, 3 E2E pass; `pnpm build` passes. Second read-only review requested; remaining items (L1–L8) are not fixed.
  - Second review: all four fixes confirmed. Follow-ups fixed too: `approveRevision` now locks event-then-revision (no deadlock with direct edits), and a direct edit supersedes a waiting member edit only when something actually changed. 82 unit, 45 DB, 3 E2E pass. Open: L1-L8 (pre-launch), no notification when a member edit is superseded.
  - **Committed and pushed 2026-11-29:** Slice 1 as commit `49d37d5` on branch `slice-1` of `github.com/paldo-dev-group/paldo-community-site` (the repo had no `main` yet; no PR opened).
  - **Slice 2 (profiles and attendance) built in the working tree, NOT committed (plan approved 2026-11-29; `sharp` + `simple-icons` approved; dev Storage bucket creation approved):** migration 0003 (`profile_social_links`, `event_attendance`, applied to dev, RLS on, no public grants); `lib/profiles/{social,service,queries}.ts`, `lib/media/avatar.ts`, `lib/attendance/service.ts`; pages `/settings/profile`, `/members/[username]`, Going / Not going panel on `/events/[slug]`, cancelled-event notice on My events. Public Supabase Storage bucket `avatars` created on the dev project via `pnpm db:storage` (WebP only, 1 MB cap, random file names). 129 unit, 59 DB, 5 E2E tests pass; `pnpm build` passes.
  - **Known limits to decide before launch:** (1) the Supabase CDN keeps serving a deleted public avatar for a while (verified: still served 30 s after deletion with a 20 s cache setting), so "avatar deleted" is true in Storage but not instantly on the public URL; a private bucket with signed URLs would fix it. Cache time is 300 s. (2) The dev DATABASE_URL uses the session-mode pooler (max 15 clients); production should use the transaction-mode pooler (port 6543), and `DB_POOL_MAX` controls the per-process pool. (3) No browser-side crop (server center-crops), no report/reset of profile photos (Slice 3), no account deletion (Slice 4).
  - Next (old note): founder decides which findings to fix (recommended: H1, M1–M3, L8, L1, L4 now; the rest before launch), then re-run all checks.
  - To make the first admin: set `role='admin'` on your own row in `profiles` via the Supabase SQL editor after you sign up.
  - Next: step 5 event domain, 6 moderation, 7 announcements, 8 UI, 9 tests + review.
- **Plan:** v1.2. D1 (scope) and D2 (authorization model) approved; other decisions pending (plan §17).
- **Next step:** founder approves the Slice 1 implementation plan; Phase 0 discovery (non-code) runs in parallel.

## UI redesign from Figma (started 2026-12-04, branch `feature/ui-redesign-theme`, NOT committed)

- Source: Figma file "Portfolio", canvas "Paldo Dev Community Site" (node 915:246). Design note: `docs/superpowers/specs/2026-12-04-ui-redesign-slice-1-design.md`; plan: `docs/superpowers/plans/2026-12-04-ui-redesign-slice-1.md`.
- **Slice 1 built (approved 2026-12-04):** one dark theme in `app/globals.css` (founder palette: `#101225`, `#6366F1`, `#FBBF24`, `#A5B4FC`, `#F8FAFC`; filled buttons use `#4F46E5` for AA contrast), fonts Roboto/Righteous/Poppins via `next/font`, 1440px container, new header (PDG logo, + Event, user menu in `components/site/user-menu.tsx`), footer, horizontal event card, landing page = "Upcoming Events" two-column grid (hero removed, "Share an event" is now "+ Event" in the header).
- Checks: typecheck, lint, 324 unit tests, build pass; new `tests/e2e/landing.spec.ts` (red on old code, green now); all other e2e specs pass except 2 in `recaps.spec.ts` (photo upload: "Your recap is posted." never appears), which fail the same way on untouched `staging`, so they are pre-existing and unrelated.
- E2E note: port 3000 may be taken by another project's dev server; Playwright reuses whatever is there. Use a different port (config override) if so.
- **Slice 1 shipped as PR #13** (`feature/ui-redesign-theme` → `staging`).
- **Slice 2 (Events list + event details drawer) merged into `staging` as PR #14.**
- **Slice 3 (share drawer, My events, review queue; approval always announces) merged into `staging` as PR #15 (2026-12-04).** Approve publishes and creates the new-event announcement in one transaction, then a dialog offers Open WhatsApp / I posted it / Later. Known notes: `announce_requested` is now unused (always false); review-queue search covers the newest 100 rows; trusted publishers always queue an announcement.
- **Slice 4 (member profile, member drawer, settings polish) APPROVED 2026-12-04, branch `feature/ui-redesign-profile` from `staging`, NOT committed.** Founder decisions: counts row shows real counts only (Shared / Going / Recaps; Going and Recaps for signed-in viewers only; no follow feature); profile opens in a navy "Member" drawer (`app/@drawer/(.)members/[username]`) with `/members/<username>` kept as a full page, both rendering `app/members/[username]/member-profile.tsx`; Paldo Gang member directory NOT in this slice (own plan next). "Shared by" on events is now a link to the sharer. Counts come from `getMemberCounts` in `lib/profiles/queries.ts`, which shares its filter conditions with the list queries. No "Other organizations" (no field). Settings pages: theme polish only. Read-only privacy review: no critical/high; fixed its 3 findings (host text always visible on social links; "Shared by" links only for signed-in viewers so usernames stay out of guest pages; guest counts skip the going/recaps queries). Checks: typecheck, lint, 325 unit, build pass; DB integration 125 (member counts 3/3); full e2e 45/47 (only the 2 known recaps photo-upload failures).
- **Slice 4 opened as PR #16** (`feature/ui-redesign-profile` → `staging`).
- **Event organizer (2026-12-07, branch `feature/event-organizer`).** Migration `0010` adds nullable `events.organizer` (max 80, check `events_organizer_len`); **applied to DEV and staging, not production** (0007 to 0010 still need production at launch, with approval). Prefill reads the JSON-LD `organizer` (a web address is ignored), strips a known site suffix from titles (Luma, Eventbrite, Meetup, Facebook, Partiful or the page's `og:site_name`) and drops repeated venue pieces. Optional form field on share and edit; shown as "By …" on the card and in the event page and drawer, and on moderation cards. Owner-approved; my call: organizer is a **material field**, so a non-trusted member's change on a published event waits for review (revisions made before 0010 leave it unchanged). Not in announcements, calendar file or JSON-LD. Checks: typecheck, lint, unit 344/344, DB events and moderation 50/50, events-list e2e 5/5, read-only review with no high findings (low ones fixed). **Full e2e not green on the final code:** `landing`, `link-prefill` and `member-drawer` specs failed with the DEV Supabase auth rate limit (`Request rate limit reached`) while signing in test users, and a re-run hit the same limit; the other 55 passed earlier. Re-run them once the limit resets.
- **Paldo Gang directory APPROVED 2026-12-04 (decision D14), branch `feature/paldo-gang-directory` stacked on `feature/ui-redesign-profile`, NOT committed.** Migration `0009` (`profession` enum column, `listed_in_directory boolean default true`) **applied to DEV only, with approval**; apply to staging and production (each needs approval) before merging. `/members` page (header link "Paldo Gang", h1 "All members", role pills, search over name/username/headline/skills with LIKE wildcards escaped, 24 per page, cards open the member drawer); `listDirectory` in `lib/profiles/queries.ts`; Role select and "Show me in the Paldo Gang directory" checkbox in Edit profile; role shown in the member drawer; one privacy-notice bullet added. Card social icons are decorative (links with visible destinations stay in the drawer). Checks (2026-12-05): typecheck, lint, unit 329/329, build, DB integration 132/132 (plus the NUL-search test added after: directory file 8/8), e2e 47/50 (known `recaps.spec.ts:36` and `:64`; `events.spec.ts:91` failed once under load and passed 4/4 alone). Read-only privacy review: no high or medium findings; fixed the low one (a NUL byte in the search caused a 500; control characters are now stripped). Deferred: search has no rate limit (fine at current size). At 375px the header's "Paldo Gang" link wraps to two lines.
- **Guest landing rewritten as an invitation (2026-12-08, branch `feature/landing-invite` from `staging`, NOT committed).** Hero with Join CTA (/sign-in), Vision and Mission (draft copy, founder to confirm wording), 6 member benefits, "Your profile is your portfolio" with a sample card, next 4 upcoming events, How it works, Paldo Gang, FAQ, closing Join CTA. Only `app/page.tsx` (GuestLanding) and `tests/e2e/landing.spec.ts` changed; no DB or query changes. Live member/event counts were left out (would need a new query). Checks: typecheck, lint, unit 344/344, landing e2e 6/6, viewed at 375px and 1440px.
- **Backlog (one slice each, each needs approval):** follow feature (following/followers in the member drawer design), "Other organizations" on profiles, Luma/source filter pills, Dashboard page.

## Slices

1. **Share & announce** — Google/GitHub sign-in, share form, moderation + edit re-review, public pages, share queue.
2. **Profiles & attendance** — profile editing, avatar upload, social links with icons, Going / Not going.
3. **Event recaps** — posts with photos, processing, reporting/takedown.
4. **Pilot hardening** — ICS, SEO, legal pages, backups, error tracking, accessibility/E2E.

## Decisions

| ID | Decision | Status |
|---|---|---|
| D1 | Scope: link-based sharing, attendance, recaps, profiles; no WhatsApp bot; no private meeting links | **Approved** 2026-11-29 |
| D2 | Server-only data layer; RLS deny-all; Supabase for Auth + Storage | **Approved** 2026-11-29 |
| D3 | ORM: Drizzle | **Approved** 2026-11-29 |
| D4 | Moderators (≥ 2), review SLA | Pending |
| D5 | Domain, brand, budget | Pending |
| D6 | Community guidelines | Pending |
| D7 | Launch destination: Paldo Events group only | Pending |
| D8 | Moderator self-approval only when no other moderator | **Approved** 2026-11-29 |
| D9 | Single event type (shared link) + Paldo-organized tag | **Approved** 2026-11-29 |
| D10 | Recaps postable by any signed-in member | **Approved** 2026-11-29 |
| D11 | Recap photos publish immediately with report + takedown | **Approved** 2026-11-29 |
| D12 | Profiles members-only by default, public opt-in | **Approved** 2026-11-29 |
| D13 | Simple Icons + `sharp` dependencies | Pending (approve at Slice 2/3) |
| — | Scaffold dependencies (Next.js, Tailwind, shadcn/ui, Zod, RHF, `@supabase/ssr`, Drizzle, Vitest, Playwright); `git init` + `slice-1` branch (no commits without approval); local Supabase (Docker) — **changed 2026-11-29: no Docker; founder creates a remote Supabase project used as the dev environment only** (separate staging/production projects still required before launch; no real member data in the dev project) | **Approved** 2026-11-29 |

Founder-approved critical fixes (2026-11-29): edit re-review, moderator-decided announcements, new-event idempotency key without revision, expired leases → `UNKNOWN`, single authorization model, uploads processed before becoming public.

## Intended stack

Next.js App Router + TypeScript on Vercel · Tailwind + shadcn/ui · React Hook Form + Zod · Supabase Auth (Google, GitHub via `@supabase/ssr`), Postgres, Storage · Server Actions · Vitest, Playwright · GitHub Actions · Sentry. Single Next.js app, no monorepo, no background worker in v1.

## Non-negotiable rules for implementers

- Authorization enforced server-side in every Server Action and route handler; `proxy.ts`/middleware is not an auth boundary.
- Material edits (link, title, dates, format, location) to a published event by a non-trusted member become a pending revision; the live version is unchanged until approved.
- Publishing and announcement-job creation happen in one transaction; new-event jobs are unique per `(event, destination)`.
- Moderators decide whether an event is announced; announcement text is server-generated and links to the Paldo event page.
- Uploads (avatars, recap photos): signature-validated, size-limited, re-encoded with all EXIF/GPS stripped, public only after processing.
- Social platform detection runs on the server using parsed hostnames (exact or approved subdomain), never substring matching.
- Attendee names visible only to signed-in members; guests see counts.
- No server-side fetching of user-submitted URLs in v1.
- Never send staging/test messages to the production WhatsApp group; never require members to connect personal WhatsApp accounts.
- Timestamps in UTC with an IANA timezone (default `Asia/Manila`); always display the timezone.

## Workflow

Follow `Werald AI Vault/04 Workflows/Global-Development-Workflow.md`: plan → explicit approval → implement in scope → verify → independent review for auth/DB/security changes → update this file. Commits, pushes, deployments, new dependencies, and remote DB changes each need separate explicit authorization.

## Open questions

- Events shared per week today? (Phase 0 baseline)
- Is the Paldo Events group admin-only posting?
- Hosting budget — photo storage is the main cost driver; Supabase free tier pauses inactive projects; Vercel Hobby is non-commercial only.

## Change log

- 2026-11-29 — Plan v1.0 reviewed; v1.1 written; this file created.
- 2026-11-29 — v1.2: founder approved scope and critical fixes; events simplified to link-based sharing; added Going / Not going, event recaps with photos, profiles with avatar and social links; private meeting links cut.

## Slice 2 security review (independent, read-only)
No critical or high findings. Fixed after approval ("Yes do items 1 to 5, accept the risk"):
- Profile links show their real hostname next to the label (phishing risk).
- Avatar input cap lowered to 16 MP and the image is decoded once (the 128 px size comes from the 512 px result). Tests added: pixel bomb, JPEG with trailing payload.
- Attendance toggles are no longer written to the audit log (unbounded growth).
- Link `rel` is now `nofollow noopener noreferrer ugc` (plan §9 updated; `me` removed).
- E2E asserts a rejected `javascript:` link is not stored.
Accepted risk (owner decision): avatars stay in a public bucket with unguessable names; deleted files can linger on the CDN for a while.
Still open, deferred: per-member rate limits (uploads, links, attendance); the 6 MB Server Action body limit is global; avatar files are not removed on suspend or account deletion (Slice 4); any signed-in member can see another member's upcoming Going events.
Checks after the fixes: lint, typecheck, 131 unit, 59 DB, 5 E2E all passing. Slice 2 is still uncommitted.

## Slice 3 (recaps, photos, reports) — built on branch `slice-3`, NOT committed
Decisions (owner, 2026-11-29): D10 any signed-in member can post a recap; D11 photos publish at once, report + takedown; recap photos in a PRIVATE bucket (`recaps`) served only through `/api/recap-photos/[id]` (members only, 302 to a 60 s signed URL, re-checked every view); JPEG/PNG/WebP only (no HEIC).
Built: migration 0004 (recap_posts, recap_photos, reports; RLS on, no grants; applied to dev), `lib/media/recap.ts`, `lib/recaps/*`, `lib/reports/service.ts`, upload route `POST /api/recap-photos` (one photo per request, origin + auth + streamed size cap before parsing), event-page recap section (composer, lightbox, edit/delete/report), moderator `/moderation/reports` queue, member profile recap list (members only), `pnpm db:storage` now creates both buckets (recaps: private, 5 MB).
Plain text only: recap text is stored in `body_md` but no Markdown is rendered in v1. Guests see only a recap count.
Independent security review: no critical/high. Fixed after approval: caps and event-open checked before image decoding; account re-checked under the lock; report on already-deleted content closes without a false "hidden" audit entry; Origin check hardened (compared with NEXT_PUBLIC_APP_URL; `null` and malformed refused); fewer body copies; slug derived from the event on the server; bucket limit 5 MB.
RESOLVED (owner chose browser resize): photos are shrunk in the browser (`app/events/[slug]/resize-photo.ts`, target <= 4 MB, 2048 px max, WebP or JPEG, orientation applied) before upload so requests fit under Vercel's ~4.5 MB body limit. The server still validates and re-encodes everything. An E2E test checks a 6 MB+ noise JPEG uploads under 4.5 MB.
Deferred: per-member rate limits (uploads, reports); cooldown after a dismissed report; per-image DB/Auth round trips (batch-sign thumbnails if slow); orphan-file reconcile script; hidden photos keep their files (policy to document); profile-photo reports/reset and browser-side avatar crop (plan §9); account deletion cleanup (Slice 4).

## Slice 4, items 1 to 5 (pilot hardening) — built on branch `slice-4`, NOT committed
Scope approved 2026-11-30: items 1 to 5 only (ICS, JSON-LD and sitemap, privacy and guidelines, backups and error tracking, accessibility pass). Account deletion, rate limits and the other launch-readiness items are a later slice. Owner defaults I applied: no Sentry (no new dependency), structural a11y checks in Playwright instead of an axe dependency.
Built:
- Calendar: `/calendar.ics` (subscribable, upcoming published events) and `/events/[slug]/calendar.ics` (published or cancelled; else 404). `lib/events/ics.ts` (escaping, line folding, UTC, CANCELLED status; no organizer or attendee fields). "Add to calendar" on event pages, feed link on /events and the footer.
- Search and sharing: schema.org Event JSON-LD on public event pages only (never on a private preview, no sharer or attendee data, `<` escaped), `app/sitemap.ts` (public events and static pages only, no profiles), `app/robots.ts`. Both read per request (`connection()`), confirmed dynamic in the build output.
- `/privacy` and `/guidelines` plus a footer. Both are marked DRAFT by `LEGAL_IS_DRAFT` in `components/site/legal.tsx` until the owner approves the wording and the Data Privacy Act review (plan §11) is done. Contact details are a placeholder. Onboarding links the guidelines.
- Error tracking: `instrumentation.ts` logs one privacy-safe JSON line per failed request (no query strings, headers or DB error messages). `app/error.tsx` and `app/not-found.tsx` added (Next 16.4 uses `retry`, not `reset`).
- Backups: `pnpm backup:db` (pg_dump, needs PostgreSQL 17 client) and `pnpm backup:storage`, `docs/operations.md` runbook with restore steps. `/backups/` is git-ignored.
- Accessibility: Playwright structural checks (lang, title, one h1, one main, heading order, labels, names, alt, duplicate ids, skip link first) over public, member and moderator pages. They found and I fixed: no h1 on /sign-in and /onboarding, and h3 straight under h1 on /events (`EventCard` now takes `headingLevel`).
Verified: lint, typecheck, 152 unit tests, production build, 12 E2E tests all pass. The DB suite was not re-run (no database code changed).
NOT verified / open:
- `backup:db` has never run end to end: this machine has pg_dump 14, the server is 17, and Docker is not running. Needs approval to install PostgreSQL 17 tools (or start Docker). The restore test (docs/operations.md section 4) has not been performed and there is no restore-storage script yet.
- Not independently reviewed (project rule for security-adjacent changes). The new public surfaces are the calendar feeds, sitemap, JSON-LD and the logger.
- No colour-contrast, screen-reader or keyboard-flow testing beyond the skip link; the onboarding page has no E2E accessibility check (needs a user without a profile).
- Production must set `NEXT_PUBLIC_APP_URL`: the feed, sitemap and JSON-LD fall back to localhost without it.
- Calendar feeds, sitemap and the home list do not yet hide events from suspended members (pre-launch item, same as the rest of the site).
Independent security review (2026-11-30): no critical or high findings. Fixed afterwards: privacy notice no longer promises automatic deletion (says it is done by hand, mentions backups and public profile-photo links); sitemap is now a route handler with cache headers and the per-event 404 is cacheable; backup-db passes the connection details through environment variables (password not in `ps`) and removes partial files on failure; backup-storage refuses paths outside its folder; `siteUrl()` throws in production if `NEXT_PUBLIC_APP_URL` is unset; production error logs withhold messages; the feed includes cancelled upcoming events.
Backup and restore verified on 2026-11-30 against the dev project with PostgreSQL 17 (see docs/operations.md); the data was nearly empty, so repeat on staging with realistic data.
Still open from the review: real account deletion (events.creator_id has no delete rule, public queries inner-join profiles, storage files are not purged) is a launch-readiness item; the sitemap stops at 500 upcoming and 500 past events; the avatars bucket is public (accepted earlier).

## Slice 5 (launch readiness) — built on branch `slice-5`, NOT committed
Scope approved 2026-11-30: all of 5a, 5b, 5c. Owner answers: suspended members' already-published events stay public with the name hidden (moderators can unpublish individually); rate limits live in our own Postgres (no new dependency, no IP stored).
Built:
- **5a Accounts** (`lib/accounts/{service,queries}.ts`): admin-only suspend and reinstate at `/moderation/members` (reason required, audited, admins can't be suspended through the app, role re-checked in the DB under a lock). Self-service deletion at `/settings/account` (typed username confirmation, then `/goodbye`): removes avatar, social links, attendance, recap posts and photos (and their files), reports they filed and reports about their recaps; withdraws their pending events; published events stay with the name hidden; the profile row becomes an anonymous "Deleted member" placeholder (status `deleted`); pending edits are rejected; the last active admin can't delete themselves. The sign-in account is soft-deleted with `auth.admin.deleteUser(id, true)`. **Verified on dev:** this clears the email, identities and profile metadata, so no fallback migration is needed. Privacy notice now describes this.
- **5b Abuse limits and config:** `rate_limits` table (migration 0005, applied to dev with your approval, RLS on, no public grants) and `checkRateLimit` (`lib/rate-limit`): one atomic upsert per fixed window, member id only. Budgets: 30 photo uploads and 10 event edits/withdrawals, 60 attendance changes, 10 profile saves per 10 minutes; 10 reports per hour. `lib/env.ts`: a production server refuses to start with missing or inconsistent settings (called from `instrumentation.ts register()`); seed, storage setup, DB tests and E2E tests refuse to run unless `NEXT_PUBLIC_SUPABASE_URL` is the project named in `DEV_SUPABASE_PROJECT_REF` (added to your `.env.local` and `.env.example`; local Supabase is always allowed). `pnpm db:storage` on staging or production needs `CONFIRM_SUPABASE_PROJECT_REF` typed explicitly. Vercel firewall rule is documented, not code.
- **5c:** L4 (display name cleaned at onboarding), L8 (`approveRevision` refuses a new start time already passed), `docs/launch-checklist.md`, plan §17 table refreshed (D10, D11 approved; D6, D8, D9, D12, D13 built as recommended and **awaiting your confirmation**; D4, D5, D7 still pending).
Tests added: `tests/unit/env.test.ts`, L4 unit test, `tests/integration/accounts.test.ts` (suspend, delete, rate limits), an L8 integration test, `tests/e2e/accounts.spec.ts`.
Still to do before this slice is called done: results of the full DB and E2E runs, independent read-only security review of 5a and 5b, then fixes. Commit, push and PR need your approval.
Known limits: suspended members' name hiding on events relies on `showAttribution`/profile status checks already in queries (verify in review); calendar feeds and sitemap still list a suspended member's published events (by design, per your answer).
Independent security review of Slice 5 (2026-11-30): no critical findings. Fixed (owner chose "M1, M2 and cheap lows"): M1 every member write now locks the profile and requires it to be active (`lib/accounts/lock.ts`; deletion also takes the per-member share lock), so a request in flight during deletion or suspension can't write afterwards; M2 the dev-project guard now also checks `DATABASE_URL` (host or pooler user must contain the declared ref; local must match local); preview deployments can't use `APP_ENV=production`; `deleted-` usernames and the "Deleted member" name are reserved; rate limits added for avatar, links, recap posts and sharing, with sampled pruning; E2E cleanup refuses an empty prefix. Verified: lint, typecheck, 167 unit, 94 DB, 14 E2E pass.
NOT fixed (reported, owner declined for now): M3 post-commit file and auth-account cleanup is best effort (orphaned files possible if the server dies right after a delete; a failed sign-in-account deletion is only logged); suspended members can't delete their own account; fixed-window limiter can allow up to 2x the budget at a window edge. Production build and commit/push/PR not done yet.

## Slice 5 follow-ups (the three accepted review items) — branch `slice-5-followups`, NOT committed
- **M3 cleanup queue:** new table `cleanup_tasks` (migration 0006, applied to dev with approval; RLS on, no grants). Account deletion now records every file to remove (recap photos, avatar sizes) and the sign-in account removal in the same transaction as the deletion, then runs them (`lib/accounts/cleanup.ts`). A failed task stays queued with an attempt count and error text; missing files/accounts count as done. Admins see how many are waiting on `/moderation/members` and can press "Run cleanup now". There is no scheduled retry yet (no cron in v1): the retry is that button, or a Vercel cron route if you want one later.
- **Suspended members can delete their own account:** `requireProfileOrSuspended` is used only by `/settings/account`; the sign-in "account not available" message links to it. The rest of the site stays closed to them.
- **Rate-limit window edge:** limiter now uses a sliding estimate over the current and previous windows (`lib/rate-limit/estimate.ts`), so a burst across a boundary can't double the budget.
Verified: lint, typecheck, 169 unit, 98 DB, 15 E2E pass. `pnpm build` not run (dev server on port 3000 still running). Apply migration 0006 to staging/production deliberately.

## Staging and production setup (2026-11-30)
- Owner is setting up separate staging and production Supabase projects, Google and GitHub OAuth apps per environment, and Vercel variables. New guide: `docs/oauth-setup.md` (linked from `docs/launch-checklist.md`; uncommitted).
- Staging database migration reported done by the owner. Production migration, storage buckets (`pnpm db:storage` with `CONFIRM_SUPABASE_PROJECT_REF`), first admin and announcement destination are NOT confirmed. Run from a separate terminal so the database password never enters chat.
- Vercel was building the old `slice-1` branch because the GitHub repo's default branch is `slice-1`. A production deployment from `main` (`e9dac69`) is now Ready. Owner still needs to set the GitHub default branch and the Vercel Production Branch to `main`.
- `NEXT_PUBLIC_APP_URL` is one variable scoped to Production and Preview with the same value; split when staging has its own address.
- Sign-in bug found: Supabase Site URL and Redirect URL used `http://`; the app requests `https://` and appends `?next=`, so the redirect entry must be `https://<site>/auth/callback**` (exact entries do not match). Symptom: landing on `/?code=...` still signed out. Retry result not yet reported; check staging for the same typo.
- Open question: a dummy user for development (A: dev-only seed of fake members/events; B: second GitHub account). Owner has not chosen; no dev-only login shortcut recommended.
- Vault notes saved: `Werald AI Vault/02 Projects/PaldoDevelopersGroup/` (Overview, Current-State, Decisions, Backlog).
- Owner reports (2026-11-30): staging and production are working; Supabase auth settings, sign-in redirects, the `main` branch settings and production Vercel variables are done.
- Firewall: rate-limit rule created by the owner and verified via Vercel CLI (installed globally, project linked): paths `/go`, `/api`, `/auth`, 60 requests per 60 s per IP, keyed by IP, **log mode only**. Next: review activity, then enforce.
- Announcement destination SQL (production `Paldo Events`, staging fake label) was given to the owner; **not yet confirmed as run**.

## Link prefill ("Fill from link") — branch `feature/link-prefill`, NOT committed (2026-11-30)
- Approved by the owner (option A): reverses the v1 no-fetch rule for **one module only**. `CLAUDE.md`, plan §6.2/§11 and the change log (v1.4) say so. Plan: `docs/superpowers/plans/2026-11-30-link-prefill.md`. No new dependency, no migration, nothing fetched is stored.
- Code: `lib/events/preview/{address,fetch,parse,index,member}.ts`; `previewEventLinkAction` in `app/share/actions.ts`; `components/site/link-prefill.tsx`; `prefill` prop on `EventForm` (share form only, not edit); `linkPreview` budget (10 per 10 min per member) in `lib/rate-limit`.
- Fetcher: https and 443 only, all resolved addresses must be public (default-deny IPv6 outside 2000::/3), socket connects to the checked address, 3 redirects each re-checked, 5 s, 512 KB, HTML only.
- Independent read-only security review: one High (regex backtracking in the parser could stall the server for tens of seconds on a hostile page). Fixed with a single-pass scanner and a work budget; 9 hostile-input timing tests added (each RED before, GREEN after). Also fixed Low L2 (extra IPv4/IPv6 ranges). L1 fixed afterwards at the owner's request: shared `cleanText` now also strips bidi isolates U+2066-2069, U+061C, U+00AD and U+180E (affects manual entry too; 11 unit tests, 4 RED first; the regex now uses `\u` escapes, no raw invisible characters). **Not fixed:** L3 only the first resolved address is tried (functional, not security).
- Verified: lint, typecheck, 258 unit, 100 DB (full run, before the parser rewrite; the 2 link tests re-run after it), 17 E2E (real fetch of example.com) all pass. **Not run:** `pnpm build` (dev server holds `.next`), real Luma/Meetup/Facebook pages, behaviour on Vercel (outbound networking unconfirmed; see launch checklist section 5).
- Deviation noted: the Task 5 DB test and the Task 6 E2E test were written after/alongside the code, not watched failing first.
- Next: owner decides commit, push and PR; then try real links on staging. The UI/UX redesign is on hold until this lands.

## Link-first share flow (Part 1) — branch `feature/link-first-share`, NOT committed (2026-11-30)
- Plan approved by the owner: `docs/superpowers/plans/2026-11-30-link-first-share-and-covers.md` (copy fetched covers onto our storage, with safeguards; Part 1 flow first; Part 2 covers needs a migration, which still needs separate approval).
- Part 1 built: `/share` now opens with only the **Event link** field plus **Get details** and **Enter details myself** (`components/site/share-flow.tsx`). Get details reads the page and opens the normal form prefilled and editable; invalid links and rate-limit messages keep the member on step 1 with the link kept; an unreadable page opens the form with the link kept and a calm note. The old inline "Fill from link" button and `prefill` prop were removed. `previewLinkForMember` now returns a `reason` code.
- Verified: lint, typecheck, 258 unit, link-budget DB tests (2), E2E: 19 passed in the full run before two older tests were updated for the new first step, then events and link-first specs re-run (7 passed). Not run: `pnpm build`, full DB suite (only the two link tests changed), real Luma/Meetup pages.
- Deviation: the new E2E spec was written after the UI, not before.
- Next: owner decides commit/push/PR for Part 1; Part 2 starts with Task 1 to 3 (no DB), then the migration approval gate (Task 4).

## Event covers, Part 2 tasks 1-3 — local branch `feature/event-covers` (stacked on `feature/link-first-share`), NOT committed (2026-11-30)
- Task 1: `fetchBytes(url, { accept, types, maxBytes })` in `lib/events/preview/fetch.ts` is now the one fetch path; `fetchHtml` wraps it (same behaviour, same failure names). Image rules: JPEG/PNG/WebP, 5 MB (`IMAGE_TYPES`, `IMAGE_MAX_BYTES`). New failure `wrong_type` (bytes only).
- Task 2: `parsePreview(html, tz, baseUrl?)` also returns `image` (og:image, og:image:secure_url, twitter:image, then JSON-LD Event image): absolute https only, relative resolved against the page address, no credentials, max 2000 chars.
- Task 3: `lib/media/cover.ts` `processCover(Buffer)` sniffs by bytes, limits pixels, applies orientation, crops to 1200x630 (thumb 480x252), WebP, no metadata, min side 200 px.
- Verified: lint, typecheck, unit (all pass). No database or storage change yet.
- (Superseded: Task 4 was approved and applied to dev; see the next section.) **Stopped at the Task 4 gate:** the migration (`events.cover_path`, `cover_thumb_path`, `cover_origin`) and the `event-covers` bucket need the owner's approval; dev project only, staging and production by the owner. Legal pages need a real takedown email before covers go live.

## Event covers, Part 2 tasks 4-8 — local branch `feature/event-covers`, NOT committed (2026-11-30)
- Task 4: migrations `0007` (3 columns + check) and `0008` (corrected check: NULL origin slipped through) applied to the **dev** project only; `event-covers` public bucket (1 MB, WebP only) added to `scripts/setup-storage.ts` and created on dev. Staging and production: owner runs both migrations and `pnpm db:storage`.
- Task 5: `lib/events/cover.ts` `setEventCover` / `removeEventCover` / `applyCoverInput`. Who may change a cover: the owner while pending or changes requested (and on a live event if they have the publish-directly flag); moderators while live or waiting. Replaced and removed files go to `cleanup_tasks`; `transitionEvent` clears the cover and queues the files when an event becomes withdrawn, rejected or expired. Audit actions `event.cover_set`, `event.cover_removed`.
- Task 6: `fetchLinkDetails` (page details + cover, image failure never fails the call); `previewLinkForMember` returns `cover.dataUrl` (WebP, 1200x630) and never the page's own image address. One `linkPreview` rate-limit unit.
- Task 7b: `components/site/cover-field.tsx` (upload, replace, remove, browser shrink, fetched cover placed in the file input); `lib/events/cover-input.ts` `readCoverInput` re-processes whatever the form posts; share and edit actions use it. A cover save failure after the event is saved shows a note on My events (`coverFailed`).
- Task 8: `EventCover` component (thumb on cards, large on the event page, placeholder when none), credit line "Cover image from {host}" for link-origin covers, Open Graph image and JSON-LD `image` for public events only, moderator "Remove cover image" (review queue and live list).
- Docs: guideline "Cover images" rule added (draft), `CLAUDE.md` fetch and upload rules updated, launch checklist items added (takedown email is a blocker for covers).
- Independent read-only review (subagent) found 1 High, 5 Medium, 3 Low; SSRF, tampered uploads, authorization, public queries and XSS had no findings. Fixed test-first: queued cover deletions now run right after the change (removed/replaced files are gone at once); moderators can remove a cover in any status (cancelled, unpublished too); the cover field returns focus after Remove, has `aria-describedby`/`aria-invalid`; card image is decorative (`alt=""`).
- Rulings (not fixed, owner may overrule): (a) withdraw/reject/expire still only queue files (run by the next cover change or the admin "Run cleanup now"; private statuses, random names); (b) unpublish keeps the cover (so Restore keeps it; a moderator uses Remove cover for abuse); (c) `coverOrigin=link` is trusted from the form, so a member could mislabel their own upload as "from {link host}" (a courtesy credit; moderators can remove); (d) sharp runs before the rate limit on share/edit (5 MB cap and pixel limits apply); (e) fixed WebP quality 80: a noise-heavy test image stayed under 900 KB, so no quality loop; (f) credit link goes to the stored URL, not through `/go`; (g) direct-publish cover failure shows no note.
- Verified: lint, typecheck, unit 319, full DB 119 pass (before the last review fixes), cover DB tests 20 pass after, full E2E 23 pass after fixing two locators (`link-prefill.spec.ts`), `pnpm build` passes. Not tested: real Luma/Meetup covers (staging).
- Not tested against real sites: fetched covers from real Luma/Meetup pages (example.com has no image); needs staging.

## Venue and street address in "Get details" — branch `feature/location-address` (stacked on `feature/event-covers`), NOT committed (2026-11-30)
- `parsePreview` now builds Location from the page's JSON-LD Event place: venue name plus street, locality and region (text or structured `PostalAddress`; country left out). Parts that would pass 120 characters are dropped, the venue always stays; an address that starts with the venue name is not repeated.
- The 120-character limit was kept on purpose: it is also a database check (`events_location_len`), so raising it to 200 would need a migration (remote DB change, needs approval).
- Only pages that publish structured event data are covered; Facebook and JavaScript-only pages give nothing. Not tried on real Luma/Meetup pages.
- Verified: lint, typecheck, unit tests pass.

## Recap photo e2e failures explained (2026-12-05) — branch `fix/recap-test-origin`
- `recaps.spec.ts:36` and `:64` were never an app bug. Running Playwright on port 3100 (port 3000 is taken locally) while `NEXT_PUBLIC_APP_URL` said `http://localhost:3000` made the upload route's same-origin check refuse every upload ("You can't add to this post."). `recaps.spec.ts:10` hard-coded the 3000 origin, which hid the mismatch.
- Fix: that test now reads the origin from `NEXT_PUBLIC_APP_URL`; the local, git-excluded `.superpowers/pw-3100.config.ts` sets the address to port 3100. Full e2e: 50/50.
- Deploy check: each Vercel project's `NEXT_PUBLIC_APP_URL` must exactly match that site's address, or members can't add recap photos there.

## Luma-style Events list (2026-12-05) — branch `feature/luma-events-list`, NOT committed
- Owner approved the plan. `/events` and Home use a timeline (`components/site/event-timeline.tsx`, `lib/events/timeline.ts`): day markers (h2) with date and weekday, a dotted line, cards (h3) with time and timezone, title (the stretched link), site and "shared by", venue or Online, square cover thumbnail, answer row. Paldo palette kept; Luma's layout only.
- Answer row: signed-in and not answered and open → Going / Not going buttons (existing `setAttendanceAction`, which now also revalidates `/events` and `/`); answered → green "Going" or grey "Not going" badge (changed from the drawer); guests → going count only; members → avatars (max 5) and +N.
- `listEventSocial` (`lib/attendance/service.ts`): three batched queries per page, active members only, guests get the count only.
- Checks run: typecheck, lint, unit 334, build, DB 137/137, e2e 54/55 then the one failure (`landing.spec.ts:18`, assumed the whole card was a link) fixed and re-run with the list and drawer specs (20/20). Full e2e not re-run after the last two small fixes. Read-only privacy review: no medium or higher; fixed two lows (blank space beside the buttons did not open the card; day marker separator for screen readers).
- Real Luma links tested with the prefill (owner's three links): date, time, venue and cover work; organizer is in the page data but not read. Title keeps a " · Luma" suffix and one venue repeated a place. **Next slice (approved): organizer field (migration, dev then staging, each needs approval), plus those two prefill fixes.** Then the guest landing page (draft in chat; owner is making a Figma).

## Guest landing page (2026-12-05) — branch `feature/guest-landing`, NOT committed
- Owner approved the draft from chat (no Figma yet; the owner is making one, replace this when it exists). `app/page.tsx`: guests see a hero (h1 "Tech events in the Philippines, shared by the community.", the footer tagline, Browse events and Sign in), "Coming up" (next 3 events in the timeline, count only, no buttons), "How it works" (3 steps), and "The Paldo Gang" box linking to `/members`. Signed-in members skip it and see "Upcoming Events" (6 events, timeline) as before.
- `EventTimeline` has a `nested` prop (day markers h3, card titles h4) so headings stay in order under a section heading; `EventCard` takes `headingLevel`.
- Copy is a draft: the WhatsApp announcement step in "How it works" describes the moderator flow as built.
- No database change. Tests: three landing specs (guest page, at most three events and no buttons, members skip the hero).
