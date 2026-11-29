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
  - Next (old note): founder decides which findings to fix (recommended: H1, M1–M3, L8, L1, L4 now; the rest before launch), then re-run all checks.
  - To make the first admin: set `role='admin'` on your own row in `profiles` via the Supabase SQL editor after you sign up.
  - Next: step 5 event domain, 6 moderation, 7 announcements, 8 UI, 9 tests + review.
- **Plan:** v1.2. D1 (scope) and D2 (authorization model) approved; other decisions pending (plan §17).
- **Next step:** founder approves the Slice 1 implementation plan; Phase 0 discovery (non-code) runs in parallel.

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
