# Paldo Developers Group — Product & Engineering Plan

**Document status:** Proposed v1.2
**Date:** November 29, 2026
**Product:** Paldo Developers Group Community Platform
**Tagline:** Build together. Grow together. Paldo together.

> **Approved** marks founder-approved decisions. **[Decision pending]** marks recommendations awaiting approval. See §17 (decisions) and §18 (change log).

---

## 1. Executive summary

A community website where Paldo members **share tech events by pasting a link**, see **who from the community is going**, and afterwards **post a recap with photos**. Every member has a **profile** with their social links and photo.

The flagship workflow is **paste, share, show up**:

1. A member pastes an event link and adds a title and date.
2. A moderator approves it; it gets a permanent page on the site.
3. A moderator posts it to the Paldo Events WhatsApp group with one click.
4. Members mark **Going** or **Not going** and can see who else is coming.
5. After the event, members post a **recap** with photos.

WhatsApp remains the conversation channel. The website is the permanent, searchable home for events, attendance, recaps, and member profiles.

### Problem statement

Event links shared in WhatsApp get buried in chat history. Members miss events, don't know which other members are attending, and there is no record of what happened afterwards.

### Goals

- Make sharing an event take under a minute.
- Show which community members are attending, to encourage people to go together.
- Keep a visual history of community participation through recaps.
- Give members a profile that represents them (bio, skills, socials, photo).
- Keep announcing to WhatsApp a one-click task for moderators.

### Non-goals for v1

- Full event management (agendas, capacity limits, ticketing, payments, check-in).
- Private meeting links or attendee-only information. **Approved: cut.**
- Unattended WhatsApp bot delivery (WAHA, Baileys, whatsapp-web.js).
- Server-side fetching/scraping of event pages.
- Chat, comment threads, direct messages.
- Recurring-event series, multi-language UI, native mobile apps, gamification.

## 2. Phase 0 — Discovery (before building)

| Question | Method | Output |
|---|---|---|
| How many events are shared per week today? | Count event links in the WhatsApp group over the last 3 months | Baseline volume |
| Do members want to see who's going and post recaps? | Short interviews with 5–8 members | Validated priorities |
| Who will moderate? | Founder names at least 2 moderators | Moderation capacity and review SLA |
| Is the Events group admin-only? | Check group settings | Who can post announcements |
| Budget and domain | Founder decision | Hosting tier (photo storage drives cost), domain, brand assets |

**Exit criteria:** baseline recorded, at least 2 named moderators, domain and budget confirmed, community guidelines (§11) approved.

## 3. Scope and priorities

| Slice | Scope | Estimate |
|---|---|---|
| **Slice 1 — Share & announce** | Google/GitHub sign-in; basic profile from OAuth; share-event form (link, title, date); moderation (approve / request changes / reject, edit re-review); public event list and pages; share queue (Copy / Open WhatsApp / Mark posted); Open Graph previews | ~2 weeks |
| **Slice 2 — Profiles & attendance** | Profile editing (bio, headline, skills, location); avatar upload; social links with auto-detected icons; Going / Not going with attendee lists; "My events" | ~1.5 weeks |
| **Slice 3 — Event recaps** | Recap posts with photo uploads; photo processing (resize, strip metadata); reporting and moderator takedown | ~1.5 weeks |
| **Slice 4 — Pilot hardening** | ICS calendar feed; schema.org Event JSON-LD; sitemap; privacy notice and guidelines; backups; error tracking; accessibility and E2E pass; pilot | ~1 week |
| **Later (demand-driven)** | Member directory and search (Paldo Connect); weekly digest; project showcase (Paldo Builds); Opportunities; learning resources; mentorship; Paldo Dust; hackathons/certificates | — |

Estimates assume one part-time developer and must be re-estimated once the team is confirmed.

| Feature | Priority | Slice |
|---|---|---|
| Sign in with Google (Gmail) or GitHub | P0 | 1 |
| Share event by link + title + date | P0 | 1 |
| Moderation and edit re-review | P0 | 1 |
| Public event list and event pages | P0 | 1 |
| Manual WhatsApp share queue | P0 | 1 |
| Member profile with avatar and social links | P0 | 2 |
| Going / Not going and attendee lists | P0 | 2 |
| Event recaps with photos | P0 | 3 |
| Reporting content | P0 | 3 |
| ICS feed, SEO structured data | P0 | 4 |
| Member directory and search | P1 | Built 2026-12-04 ("Paldo Gang", `/members`; see D14) |
| Weekly digest | P1 | Later |
| Project showcase, Opportunities | P1 | Later |
| Learning resources, mentorship | P2 | Later |
| Paldo Dust | P2 | Later |
| Hackathons and certificates | P3 | Later |
| Unattended WhatsApp bot | Deferred | Re-evaluate with data (§10.6) |

## 4. Users and permissions

Model: a `role` enum (`member`, `moderator`, `admin`) plus a `can_publish_directly` flag for trusted members (off at launch).

| Capability | Guest | Member | Member + publish flag | Moderator | Admin |
|---|---|---|---|---|---|
| Browse published events | Yes | Yes | Yes | Yes | Yes |
| See attendee **count** | Yes | Yes | Yes | Yes | Yes |
| See attendee **names and profiles** | No | Yes | Yes | Yes | Yes |
| Mark Going / Not going | No | Yes | Yes | Yes | Yes |
| Share events | No | Yes | Yes | Yes | Yes |
| Publish without review | No | No | Yes | Yes | Yes |
| Edit own published event without re-review | No | No | Yes | Yes | Yes |
| Post recaps and photos | No | Yes | Yes | Yes | Yes |
| Edit own profile | No | Yes | Yes | Yes | Yes |
| Report content | No | Yes | Yes | Yes | Yes |
| Review submissions, unpublish, remove content | No | No | No | Yes | Yes |
| Post the announcement to WhatsApp (approval always announces) | No | No | No | Yes | Yes |
| Manage share queue | No | No | No | Yes | Yes |
| Manage roles, suspend users | No | No | No | No | Yes |

Rules:

- Authorization is enforced on the server in every Server Action and route handler. UI hiding is never authorization.
- `proxy.ts`/middleware may redirect unauthenticated users for UX but is **not** an authorization boundary.
- Moderators should not approve their own submissions when another moderator is available.

## 5. Information architecture

```text
Public
├── Home
├── Events
│   ├── Upcoming (default) / Past
│   └── Event page /events/[slug]
│       ├── Details + link to original event
│       ├── Who's going (count for guests; names for members)
│       └── Recap (after the event starts)
├── Members /members/[username]  (members-only by default; public opt-in)
├── About / Community guidelines / Privacy
├── Sign in
└── calendar.ics

Member
├── Share an event
├── My events (shared, going)
├── Profile (edit, avatar, social links)
└── Settings (profile visibility, attribution, delete account)

Moderation / Admin
├── Review queue (new events + pending edits)
├── Share queue
├── Reports
├── Events (unpublish / cancel)
├── Members and roles (admin)
└── Audit log (admin)
```

## 6. Events

### 6.1 One event type: a shared link

Every event is a link to an event page hosted elsewhere (Luma, Meetup, Facebook, Eventbrite, a company site, etc.). Community-organized events are shared the same way, using whatever page the organizers created. Moderators can tag an event **Paldo-organized**. **[Decision pending: single event type]**

### 6.2 Share form

| Field | Required | Notes |
|---|---|---|
| Event link | Yes | HTTPS only; normalized for duplicate detection |
| Title | Yes | Max 120 chars |
| Start date and time | Yes | Timezone default `Asia/Manila`, shown explicitly |
| End date and time | No | Must be after start |
| Format | No | Online / in person / hybrid |
| Location | No | City or venue name, max 120 chars |
| Short note | No | "Why it's worth going", max 280 chars, plain text |
| Show "Shared by me" | No | Default on (members are already identifiable in the community); can be turned off |
| Ask moderators to announce in WhatsApp | No | Default on; the moderator decides |

Event pages and WhatsApp previews use a generated Open Graph image built from the title and date. **Link prefill (approved 2026-11-30, v1.4):** a "Fill from link" button on the *share* form (not the edit form) asks the server to read the pasted page and fills only empty fields: title (`og:title`), note (`og:description`), and start/end/location when the page publishes a schema.org Event date with a timezone offset. Everything is untrusted, cleaned, capped, plain text, and nothing is stored. The fetcher (`lib/events/preview/`) allows https and port 443 only, requires every resolved address to be public (blocks private, loopback, link-local and metadata ranges, IPv4-mapped and NAT64 forms), connects to the address it checked, follows at most 3 redirects (each checked again), times out at 5 s, reads at most 512 KB, accepts HTML only, sends no cookies, and is limited to 10 uses per member per 10 minutes. Cover images are not fetched (possible later option).

### 6.3 Lifecycle

Editorial status is stored. Temporal state (upcoming / happening / past) is **derived** from `starts_at`/`ends_at`.

```mermaid
stateDiagram-v2
    [*] --> PENDING_REVIEW: Share
    PENDING_REVIEW --> WITHDRAWN: Member withdraws
    PENDING_REVIEW --> CHANGES_REQUESTED: Request changes
    CHANGES_REQUESTED --> PENDING_REVIEW: Resubmit
    PENDING_REVIEW --> REJECTED: Reject
    PENDING_REVIEW --> EXPIRED: Start time passed while pending
    PENDING_REVIEW --> PUBLISHED: Approve
    [*] --> PUBLISHED: Direct publish (authorized)
    PUBLISHED --> UNPUBLISHED: Moderator takedown
    UNPUBLISHED --> PUBLISHED: Moderator restores
    PUBLISHED --> CANCELLED: Sharer or moderator marks cancelled
```

- The form is short, so there are no drafts; sharing submits for review.
- Only `PUBLISHED` and `CANCELLED` events are publicly visible. Cancelled events show a banner and are excluded from upcoming lists.
- `REJECTED` is terminal; reasons are shown to the sharer.
- Pending events whose start time passes become `EXPIRED` (checked on read and by a daily cleanup).
- Only the first transition into `PUBLISHED` can create a new-event announcement job, and only if the moderator chose to announce.
- All transitions are audited with actor and reason.

### 6.4 Editing published events (re-review) — Approved

- **Material fields:** link, title, start/end, format, location.
- When a member without the publish flag edits a material field of a published event, the change is saved as a **pending revision**; the approved version stays live until a moderator approves it. Moderators see a field-level diff.
- The short note may be edited immediately (audited).
- Approving a revision may optionally create an **update** announcement; it never repeats the new-event announcement.

### 6.5 Event page and discovery

- Upcoming events sorted by start time; past events in reverse order. Filter by format and date; search by title.
- Stable URLs: `/events/[slugified-title]-[short-id]`. Slugs never change after publication.
- Page shows: title, date/time with timezone, format/location, note, "Shared by" (if shown), Paldo-organized tag, cancellation banner, **Go to event page** button showing the destination hostname, attendance, and recap section.
- The outbound button goes through `/events/[slug]/go`, which redirects only to the stored URL (no open redirect) and counts clicks in aggregate.
- **ICS:** `/calendar.ics` for all upcoming events, per-event `.ics` download.
- **SEO:** schema.org `Event` JSON-LD, `sitemap.xml`, generated Open Graph images.

### 6.6 Duplicate detection

Normalize links (lowercase host, strip fragments and tracking parameters such as `utm_*`, `fbclid`, `gclid`). Show moderators "possible duplicate" when the normalized link matches, or title + date are similar, for any non-rejected event. Flag, don't block.

## 7. Attendance: Going / Not going

- Signed-in members can mark **Going** or **Not going** on published, non-cancelled events until the event ends. They can change or clear their answer at any time.
- One answer per member per event (database unique constraint).
- **Guests** see the count of members going. **Members** see the lists of who's going and who's not going, with avatars linking to profiles.
- Members who are suspended or deleted are removed from lists.
- This is a social signal, not registration: the event page always reminds members to register on the organizer's page.
- If an event is cancelled, members who marked Going see a cancellation notice on their "My events" page.
- The privacy notice explains that attendance is visible to other signed-in members.

## 8. Event recaps — "blog" of an event

After an event's start time, its page shows a **Recap** section.

- A recap post has optional text (Markdown, max 2,000 chars) and up to 10 photos.
- **Who can post:** any signed-in member. **[Decision pending — alternative: only members who marked Going]**
- **Moderation:** posts appear immediately; members can report a post or photo; moderators can hide it. **[Decision pending — alternative: moderator approval before photos appear]**
- Limits: max 30 photos per member per event, max 10 per post, max 10 MB per original file.
- Photos: JPEG, PNG, WebP, HEIC accepted; validated by file signature; **EXIF/GPS metadata stripped**; resized (e.g. 2048px max edge plus thumbnails) and stored as WebP; optional alt text prompted on upload.
- Display: post author, date, text, photo grid with a lightbox; newest first.
- Authors can edit or delete their own posts and photos; deleting removes the files from storage.
- **Photo guidelines:** only photos taken at the event; respect people who ask not to be photographed; anyone can request removal of a photo they appear in via the report button ("I'm in this photo and want it removed"), which moderators honor.

## 9. Profiles

### 9.1 Sign-up

Sign in with **Google (Gmail)** or **GitHub**. **Approved.** On first sign-in, an onboarding step asks for display name and username, pre-filled from the OAuth account, and confirms the community guidelines.

### 9.2 Profile fields

| Field | Notes |
|---|---|
| Display name | Required, max 60 chars |
| Username | Required, unique, lowercase `a–z 0–9 -`, 3–30 chars; used in `/members/[username]`; reserved words blocked (`admin`, `events`, …) |
| Profile photo | Upload (see §9.4); defaults to the OAuth avatar |
| Headline | e.g. "Full-stack dev at …", max 100 chars |
| Bio | Plain text or limited Markdown, max 500 chars |
| Location | Optional, free text (city/province), max 60 chars |
| Skills | Up to 10 tags, max 30 chars each |
| Open to | Optional checkboxes: collaboration, mentoring, being mentored, job opportunities |
| Social links | One or more (see §9.3) |
| Profile visibility | **Members only** (default) or **Public** **[Decision pending]** |

The profile page also shows events the member shared, events they're going to (upcoming), and their recap posts.

### 9.3 Social links with auto-detected icons

- Members add one or more links (max 10), in the order they choose; drag to reorder.
- The member pastes a URL; the platform is **detected on the server** from the hostname and shown with that platform's icon. The client may preview the detection, but the server's result is what is stored.
- Supported platforms (initial list, extendable in one config file):

| Platform | Hostnames |
|---|---|
| GitHub | `github.com` |
| GitLab | `gitlab.com` |
| LinkedIn | `linkedin.com` |
| X / Twitter | `x.com`, `twitter.com` |
| Facebook | `facebook.com`, `fb.com` |
| Instagram | `instagram.com` |
| Threads | `threads.net`, `threads.com` |
| Bluesky | `bsky.app` |
| YouTube | `youtube.com`, `youtu.be` |
| TikTok | `tiktok.com` |
| Dev.to | `dev.to` |
| Medium | `medium.com`, `*.medium.com` |
| Hashnode | `hashnode.com`, `*.hashnode.dev` |
| Stack Overflow | `stackoverflow.com` |
| Dribbble | `dribbble.com` |
| Behance | `behance.net` |
| Discord | `discord.gg`, `discord.com` |
| Anything else | Shown as **Website** with a globe icon |

- Matching is on the parsed hostname (exact, `www.`, or an approved subdomain pattern), never on substrings, so `github.com.evil.example` is not detected as GitHub.
- Validation: HTTPS only (HTTP upgraded or rejected), max 300 chars, no credentials in URLs, no `javascript:`/`data:` schemes. Duplicate URLs rejected.
- Links render with `rel="nofollow noopener noreferrer ugc"` (changed from `me ...` after the Slice 2 security review: `me` is an identity-verification signal, and `noreferrer` keeps the member-only profile address out of the Referer). Each link also shows its real hostname so a friendly label cannot hide the destination.
- Icons: brand icons from a maintained icon set (e.g. Simple Icons) bundled locally, with a generic link icon as fallback. Some brands (e.g. LinkedIn) have been removed from Simple Icons at the owner's request, so verify each icon's availability and the brand's usage guidelines at implementation. Adding the icon package needs dependency approval.

### 9.4 Profile photo upload

- JPEG, PNG, WebP (HEIC if processing supports it), max 5 MB, validated by file signature.
- Square crop in the browser; server re-encodes to WebP at 512×512 and 128×128, stripping all metadata.
- Stored at a path keyed by user ID; replacing the photo deletes the old files.
- Members can remove their photo (reverting to initials or the OAuth avatar).
- Profile photos can be reported; moderators can reset them.

## 10. WhatsApp distribution

### 10.1 Policy position

- The official WhatsApp Business Platform is not a general-purpose way to post into existing community groups; do not assume Groups API eligibility.
- WAHA, Baileys and whatsapp-web.js are unofficial, can break, and may violate WhatsApp terms. Not used in v1.
- **Manual one-click sharing only in v1. Approved.** Never require members to connect personal WhatsApp accounts.

### 10.2 Announcement decision — Approved

**Changed 2026-12-04 (founder):** approving an event always announces it. The announcement job is created in the same transaction as publishing; right after Approve, a dialog offers **Open WhatsApp** (server-generated message with the Paldo event link), **I posted it** (marks the job posted) and **Later** (stays in the Share queue). The site never posts by itself (no bot) and cannot tell whether Send was pressed, so a job counts as posted only when a moderator confirms. Members no longer choose whether to suggest an announcement. (Earlier design: moderator chose Announce now / Include in digest / Don't announce.)

### 10.3 Share queue

Moderator-only page, oldest first:

- Message preview, **Copy message**, **Open WhatsApp** (`https://wa.me/?text=<url-encoded message>`; moderator picks the group and presses Send), **Mark as posted** (records who and when), **Skip** (with reason).
- Jobs for events that are cancelled or unpublished before posting are auto-skipped.
- States (v1): `PENDING`, `POSTED_MANUALLY`, `SKIPPED`.

### 10.4 Job uniqueness — Approved

Database unique constraint on `idempotency_key`:

| Job type | Key |
|---|---|
| New event | `NEW_EVENT:{event_id}:{destination_id}` |
| Update | `UPDATE:{event_id}:{destination_id}:{revision}` |
| Cancellation | `CANCELLED:{event_id}:{destination_id}` |
| Digest | `DIGEST:{destination_id}:{iso_week}` |

Publication and job creation happen in one transaction. A skipped announcement never affects the published event.

### 10.5 Message template

Server-generated; members cannot supply message text.

```text
🚀 NEW EVENT ON PALDO

{event_title}

📅 {date} · {time} {timezone}
📍 {format_and_location_if_any}
{note_if_any}

👥 Going? Mark your attendance and see who else is coming:
{canonical_event_url}
```

- Links to the Paldo event page (which links to the organizer), so attendance drives members to the site.
- Separate templates for update, cancellation, digest. Length limits; control and zero-width characters stripped; no personal contact details.

### 10.6 Future automated delivery (deferred)

Re-evaluate only if the **manual share burden** metric (§15) shows moderators are overloaded. Preconditions: fresh terms review, written founder risk acceptance, a dedicated community-owned account tested in a private group, server-side destination IDs, a kill switch, and manual fallback kept enabled.

If built: a worker on an always-on host (co-located with the provider) leases jobs with `FOR UPDATE SKIP LOCKED`; adds `PROCESSING`, `ACCEPTED`, `RETRY_SCHEDULED`, `UNKNOWN`, `FAILED`; retries clear transient failures with backoff and jitter; **a job whose lease expires while `PROCESSING` becomes `UNKNOWN`, never `PENDING` (Approved)**; disconnected sessions pause automation and route to the manual queue.

## 11. Security, privacy, and community guidelines

### Security — approved fixes included

- Every Server Action re-checks authentication and authorization; all input validated with Zod on the server.
- Single authorization model (§12.1): server-only database access; RLS enabled deny-all on exposed tables.
- User URLs: HTTPS only, unsafe schemes rejected, hostname shown next to outbound links, `rel="ugc nofollow noopener"`.
- Markdown rendered with a restricted renderer (no raw HTML).
- Uploads (avatars, recap photos): allow-listed types, signature validation, size limits, server-side re-encode with metadata stripped, uploads via short-lived signed URLs to a private staging bucket, moved to the public bucket only after processing.
- Limits enforced in the database: e.g. max 3 pending event shares and 5 shares per day per member; photo limits in §8.
- Server-side fetching of a user URL happens only in the link-prefill fetcher (§6.2); `/go` never fetches.
- Separate Supabase projects and OAuth apps for staging and production; exact-match redirect URLs.
- Admins can suspend accounts; moderators can unpublish events and hide posts, photos, and avatars immediately.

### Privacy (Philippine Data Privacy Act of 2012)

- Privacy notice before launch covering: OAuth profile data, profile fields, attendance visibility to members, recap photos (which may show people), retention, and account deletion.
- Profiles are members-only by default; public visibility is opt-in.
- Photos have EXIF/GPS stripped; people can request removal of photos they appear in.
- Account deletion: profile, avatar, social links, attendance, and recap photos are deleted; shared events remain with attribution anonymized.
- Review DPA obligations (including whether National Privacy Commission registration applies) before launch.

### Community guidelines (draft for founder approval)

- Events must be technology-related and relevant to the community.
- Not allowed: MLM, get-rich-quick or unregistered investment schemes, phishing or misleading links, harassment, discriminatory or sexual content.
- Recap photos must be from the event; respect people who don't want to be photographed; no photos of minors without guardian consent.
- Moderators may reject, hide, or unpublish content; reasons are recorded.

## 12. Technical architecture

```mermaid
flowchart LR
    U[Guests / Members / Moderators] --> W[Next.js App Router on Vercel]
    W --> A[Supabase Auth: Google, GitHub]
    W --> D[(Supabase PostgreSQL)]
    W --> S[Supabase Storage: avatars, recap photos]
    W --> Q[Share queue]
    Q --> M[wa.me prefilled message]
    M --> G[Paldo Events WhatsApp group]
```

| Layer | Choice | Notes |
|---|---|---|
| Framework | Next.js App Router, TypeScript | Server Components by default |
| UI | Tailwind CSS, shadcn/ui | |
| Forms | React Hook Form + Zod | Shared schemas validate on the server |
| Auth | Supabase Auth via `@supabase/ssr` | Server verifies with `getUser()`/`getClaims()`, not `getSession()` |
| Database | Supabase PostgreSQL | |
| Data access | Server-only single data layer using Drizzle ORM | **Approved** (D2, D3) |
| Storage | Supabase Storage | Private staging bucket + public processed bucket |
| Image processing | Server-side (e.g. `sharp`) or a storage transformation service | Decide at Slice 2; needs dependency approval |
| Brand icons | Locally bundled icon set (e.g. Simple Icons) + fallback | Needs dependency approval |
| Mutations | Server Actions | Route handlers for ICS, `/go` redirect, OG images, health |
| Error tracking | Sentry or equivalent | |
| Analytics | Privacy-friendly aggregate | No per-user tracking |
| Tests | Vitest, Playwright, DB integration tests | |
| CI | GitHub Actions | Lint, typecheck, unit, integration, E2E on preview |

### 12.1 Authorization model — Approved

- All database access is server-side through one data layer; authorization lives in domain functions called by every Server Action.
- RLS enabled on every table in exposed schemas with no permissive policies (deny-all for `anon`/`authenticated`), or the schema is not exposed via the Data API.
- Storage controlled by bucket policies; uploads use server-issued signed URLs.
- Least-privilege database role for the app; secret keys never reach browsers.
- A test asserts the public key cannot read any table.

### 12.2 Repository structure

Single Next.js app; no monorepo.

```text
paldo-dev-group-site/
├── app/
│   ├── (public)/              # home, events, legal
│   ├── (member)/              # share, my events, profile, settings
│   ├── (moderation)/          # review, share queue, reports, admin
│   ├── members/[username]/
│   ├── calendar.ics/
│   └── events/[slug]/go/
├── components/
├── lib/
│   ├── auth/
│   ├── events/                # lifecycle, revisions, duplicates
│   ├── attendance/
│   ├── recaps/
│   ├── profiles/              # profile, social link detection
│   ├── media/                 # upload validation and processing
│   ├── announcements/         # templates, jobs
│   ├── moderation/            # reviews, reports
│   ├── validation/
│   └── db/
├── db/                        # schema + migrations
├── tests/
├── docs/
├── .github/workflows/
└── .env.example
```

### 12.3 Hosting constraints to verify before budgeting

- Photos make storage and bandwidth the main cost driver. Check Supabase Storage limits for the chosen tier; resizing to WebP keeps usage low.
- Supabase free tier pauses inactive projects and has limited backups: use a paid tier or scheduled `pg_dump` plus a storage backup.
- Vercel Hobby is non-commercial only; sponsorships would require Pro.
- Check current pricing at decision time.

## 13. Data model

| Entity | Key fields |
|---|---|
| `profiles` | id (= auth user UUID), username (unique), display_name, headline, bio, location, skills (text[] ≤ 10), open_to (text[]), avatar_path, oauth_avatar_url, visibility (`members`/`public`), role, can_publish_directly, account_status (`active`/`suspended`/`deleted`), guidelines_accepted_at, created_at, updated_at |
| `profile_social_links` | id, profile_id, platform (enum incl. `website`), url, sort_order, created_at; unique (profile_id, url) |
| `events` | id, short_id (unique), slug (unique, immutable after publish), creator_id, url, canonical_url, title, starts_at, ends_at, timezone, format, location, note, is_paldo_organized, status, show_attribution, announce_requested, current_revision, published_at, cancelled_at, created_at, updated_at |
| `event_revisions` | id, event_id, revision, proposed_fields (jsonb), author_id, status (`pending`/`approved`/`rejected`), reviewer_id, reason, created_at, reviewed_at |
| `event_reviews` | id, event_id, reviewer_id, decision, reason, announcement_decision, reviewed_at |
| `event_attendance` | event_id, profile_id, status (`going`/`not_going`), updated_at; primary key (event_id, profile_id) |
| `recap_posts` | id, event_id, author_id, body_md, status (`visible`/`hidden`/`deleted`), created_at, updated_at |
| `recap_photos` | id, post_id, storage_path, thumb_path, width, height, alt_text, status, created_at |
| `reports` | id, reporter_id, entity_type (`event`/`recap_post`/`recap_photo`/`profile`), entity_id, reason (`spam`/`inappropriate`/`i_am_in_this_photo`/`other`), details, status (`open`/`actioned`/`dismissed`), handled_by, handled_at, created_at |
| `announcement_destinations` | id, label, provider (`manual`), provider_group_ref, enabled, environment |
| `announcement_jobs` | id, event_id, destination_id, type, revision, idempotency_key (unique), payload_text, status, posted_by, posted_at, skip_reason, created_at, updated_at |
| `event_link_clicks` | event_id, day, count |
| `audit_logs` | id, actor_id, action, entity_type, entity_id, metadata (sanitized jsonb), created_at |

### Database rules

- Foreign keys everywhere; unique constraints as listed.
- Partial unique index: one pending revision per event.
- Indexes: `events(status, starts_at)`, `events(status, created_at)`, `events(canonical_url)`, `event_attendance(event_id, status)`, `recap_posts(event_id, created_at)`, `reports(status, created_at)`, `announcement_jobs(status, created_at)`.
- Checks: `ends_at >= starts_at`; HTTPS on URL columns; array length limits on `skills`; max 10 social links and max 10 photos per post (enforced in the domain layer, backed by triggers or counts in the same transaction).
- Attendance writes only allowed for published, non-cancelled events that haven't ended.
- Recap posts only allowed after the event's start time.
- Publication + job creation in one transaction; status transitions in one domain function.
- Hidden or deleted content is excluded from all public and member queries.

## 14. UI/UX requirements

### Public and member

- Mobile-first: most visitors arrive from WhatsApp on phones.
- **Share an event** is the primary action: a single short form (link, title, date; optional details collapsed).
- Event card: title, date/time with timezone, format/location, going count with up to 5 avatars.
- Event page: big **Going / Not going** toggle, attendee avatars, **Go to event page** button with hostname, recap section with photo grid.
- Recap composer: drag-and-drop or camera-roll upload, progress per photo, alt text field, preview before posting.
- Profile page: avatar, name, headline, social icons row, bio, skills, open-to badges, shared events, upcoming events, recaps.
- Profile editor: social link input that shows the detected icon as soon as a valid URL is pasted.
- Clear status for shared events (pending, changes requested, published, rejected) with moderator feedback.

### Moderation

- Review queue with duplicate warnings and diffs for pending edits; approve / request changes / reject with reasons; announcement decision.
- Share queue (§10.3). Reports queue with the reported item in context and hide / dismiss actions.
- Destructive actions require confirmation and are audited.

### Design direction (suggestion, not confirmed brand)

Developer-oriented, clean, accessible. Palette: charcoal `#101210`, lime `#C5F76B`, light `#F5F5F0`, gold `#CA8A04`. Type: Space Grotesk / DM Sans, JetBrains Mono accents. WCAG 2.2 AA: contrast (verify lime combinations), keyboard navigation, visible focus, announced form errors, alt text on photos, adequate touch targets.

## 15. Success metrics

Record a baseline in Phase 0; set targets after 4 weeks.

| Metric | Definition |
|---|---|
| Events shared / month | Published events |
| Active sharers / month | Members with ≥ 1 published event |
| Attendance marks per event | Median "Going" count per published event |
| Recap rate | % of past events with ≥ 1 recap post |
| Profiles completed | % of members with avatar + ≥ 1 social link |
| Moderation turnaround | Median share → decision time |
| Share queue age | Median publish → posted-to-WhatsApp time |
| Manual share burden | Shares per moderator per week (automation trigger) |
| Outbound clicks | `/go` clicks per event (aggregate) |
| Returning members | Signed-in members active in consecutive months |

## 16. Testing and acceptance criteria

| Scenario | Expected behavior |
|---|---|
| Sign in with Google or GitHub | Account created; onboarding asks for display name and username |
| Username taken or reserved | Rejected with message |
| Guest tries to share, mark attendance, or post recap | Redirected to sign in; Server Action rejects the call |
| Member shares event | `PENDING_REVIEW`; not public; no job |
| Non-HTTPS or `javascript:` link | Rejected |
| Moderator approves with "announce now" | Public page + one `NEW_EVENT` job in one transaction |
| Double-click approve | Exactly one `NEW_EVENT` job |
| Member edits link/title/date of published event | Pending revision; live version unchanged until approved |
| Revision approved | Live event updated; no second `NEW_EVENT` job |
| Pending event's start time passes | `EXPIRED` |
| Event cancelled before announcement posted | Job auto-skipped; banner shown |
| Duplicate link | Flagged to moderator |
| Member marks Going, then Not going | Single row updated; lists and counts correct |
| Concurrent attendance clicks | One row per member per event |
| Guest views event | Sees going count, not names |
| Member marks attendance on ended or cancelled event | Rejected |
| Recap post before event start | Rejected |
| Upload with wrong signature, too large, or 11th photo | Rejected |
| Uploaded photo with GPS EXIF | Stored file has no metadata |
| Reported photo hidden by moderator | Disappears from all views; audited |
| "I'm in this photo" report | Appears in reports queue with that reason |
| Social link `https://github.com/user` | Detected as GitHub with icon |
| Social link `https://github.com.evil.example` | Detected as Website, not GitHub |
| 11th social link | Rejected |
| Avatar replaced | Old files deleted |
| Profile set to members-only | Guests get not-found or sign-in prompt |
| Account deleted | Profile, avatar, links, attendance, photos removed; shared events anonymized |
| Member calls a moderator Server Action | Denied |
| Public Supabase key queries any table | No rows / permission denied |
| `/go` redirect | Goes only to the stored URL; click counted |
| ICS feed | Valid iCalendar; cancelled events marked |
| Staging | Uses staging Supabase and test WhatsApp group only |

Test layers: unit (validation, URL normalization, social platform detection, templates, transitions), integration against a local database (transactions, uniqueness, permissions, deny-all RLS, attendance rules), Playwright E2E (share → approve → share queue; attendance; recap upload; profile edit), accessibility checks in CI.

## 17. Open decisions

| # | Decision | Recommendation | Status |
|---|---|---|---|
| D1 | MVP scope: link-based sharing, attendance, recaps, profiles; bot out of v1 | — | **Approved** (2026-11-29) |
| D2 | Server-only data layer + deny-all RLS | — | **Approved** (2026-11-29) |
| D3 | ORM: Drizzle | — | **Approved** (2026-11-29) |
| D4 | Moderators (at least 2) and review SLA | Founder to name | Pending |
| D5 | Domain, brand assets, budget | Founder to confirm | Pending |
| D6 | Community guidelines (§11) | Approve draft | Built as the draft `/guidelines` page (banner shows until `LEGAL_IS_DRAFT` is turned off). **Awaiting your approval of the wording** |
| D7 | Launch destination | Paldo Events group only | Pending |
| D8 | Moderator self-approval | Only when no other moderator is available | Built as recommended. **Awaiting your confirmation** |
| D9 | Single event type (shared link) with Paldo-organized tag | Approve | Built as a single shared-link event type. **Awaiting your confirmation** (the Paldo-organized tag is not built) |
| D10 | Who can post recaps | Any signed-in member | **Approved** (2026-11-30, Slice 3 answers) |
| D11 | Recap photo moderation | Publish immediately; report + takedown | **Approved** (2026-11-30, Slice 3 answers; private bucket, signed links; JPEG/PNG/WebP only) |
| D12 | Default profile visibility | Members only; public opt-in | Built as recommended. **Awaiting your confirmation** |
| D13 | Icon set and image-processing dependencies | Simple Icons (verify coverage) + `sharp` | `sharp` approved and in use. **Awaiting your confirmation** of the icon set |
| D14 | Paldo Gang member directory | — | **Approved** (2026-12-04): signed-in members see every listed member; guests see only listed members with a public profile; members are listed by default and can opt out in settings; a Role field (Developer, Designer, Data Engineer, Cybersecurity, DevOps, Cloud Engineer, Other) drives the filter pills (migration 0009) |

## 18. Change log

| Version | Change | Reason |
|---|---|---|
| v1.1 | Automated WhatsApp delivery out of v1 | Low ROI vs account-restriction risk |
| v1.1 | Material edits to published events require re-review | Closes the approve-then-swap-link abuse path |
| v1.1 | Moderator decides announcements | Prevents group flooding |
| v1.1 | New-event idempotency key excludes revision | Edits must not re-send announcements |
| v1.1 | Expired worker leases → `UNKNOWN` | Avoids blind resends |
| v1.1 | Single server-side authorization model, deny-all RLS | v1.0 mixed RLS and RLS-bypassing access |
| v1.1 | Uploads processed before becoming public | v1.0 exposed unmoderated files |
| v1.1 | Added ICS, JSON-LD, `/go` redirect, Phase 0, guidelines | Missing from v1.0 |
| v1.2 | Events simplified to link + title + date (optional details) | Founder: purpose is sharing, not event management |
| v1.2 | Detailed RSVP replaced by Going / Not going with visible attendee lists | Founder request |
| v1.2 | Event recaps with photo uploads added (P0) | Founder request |
| v1.2 | Private meeting links cut | Founder decision |
| v1.2 | Profiles moved to P0 with avatar upload and auto-detected social links | Founder request |
| v1.2 | Drafts removed; sharing submits for review; `WITHDRAWN` state added | Form is short enough not to need drafts |
| v1.2 | Generic `reports` table and reports queue | Needed for photos, posts, and profiles |
| v1.2 | Announcement template links to the event page to drive attendance | Supports the Going feature |
| v1.3 | Self-service account deletion, admin suspend and reinstate, per-member rate limits in Postgres, startup environment checks | Slice 5 launch readiness. Suspended members' published events stay public with the name hidden (owner decision) |
| v1.4 | Link prefill on the share form via a hardened fetcher (reverses the v1 no-fetch rule for this module only) | Saves members typing; founder approved option A on 2026-11-30 |
| v1.5 | Approval always announces: a dialog after Approve offers Open WhatsApp / I posted it / Later; member "suggest announcing" checkbox removed | Founder decision 2026-12-04 (UI redesign slice 3) |
| v1.6 | Paldo Gang member directory moved from "Later" into scope (D14) | Founder decision 2026-12-04 |

## 19. Definition of done (v1)

A member can sign in with Google or GitHub, set up a profile with a photo and social links, and share an event by pasting a link with a title and date. A moderator can review it (including later edits), publish it, and post the announcement to the Paldo Events group from the share queue in under a minute. Members can mark Going or Not going and see who else is attending; after the event they can post a recap with photos, and anyone signed in can report content for moderators to hide. Authorization, lifecycle transitions, edit re-review, duplicate-job prevention, attendance rules, upload processing, and social link detection are covered by automated tests. The privacy notice and community guidelines are published, and backups have been restore-tested.

## 20. References

Verify current documentation before choosing versions, plans, or dependencies:

- Next.js: https://nextjs.org/docs
- Supabase (Auth with SSR, RLS, Storage): https://supabase.com/docs
- Prisma: https://www.prisma.io/docs · Drizzle: https://orm.drizzle.team/docs
- Vercel: https://vercel.com/docs
- Simple Icons: https://simpleicons.org/
- sharp: https://sharp.pixelplumbing.com/
- WhatsApp Business Platform: https://developers.facebook.com/docs/whatsapp/
- WhatsApp Terms of Service: https://www.whatsapp.com/legal/terms-of-service
- schema.org Event: https://schema.org/Event
- iCalendar (RFC 5545): https://www.rfc-editor.org/rfc/rfc5545
- Philippine Data Privacy Act / NPC: https://privacy.gov.ph/
