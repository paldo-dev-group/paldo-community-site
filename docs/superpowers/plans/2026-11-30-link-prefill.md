# Event link prefill (option A) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Fill from link" button on the share form fetches the pasted event page through a hardened server-side fetcher and prefills empty title, note, and date fields that the member can edit before submitting.

**Architecture:** One new module, `lib/events/preview/`, is the only place in the app allowed to fetch a user-submitted URL. A rate-limited Server Action calls it; a small client component copies the result into empty form inputs. Nothing fetched is stored (no migration, no new table); the moderator review flow is unchanged.

**Tech Stack:** Next.js 16 Server Actions, Node built-ins (`node:https`, `node:dns/promises`, `node:net`), Zod, Vitest. **No new dependencies** (approved 2026-11-30).

**Spec:** Approved in conversation on 2026-11-30 ("okay go"); summarized in Goal/Architecture above and in the constraints below. This reverses the v1 rule "no server-side fetching of user-submitted URLs" in `CLAUDE.md`, plan §6.2 and §11, for this module only. `/go` still uses only the stored URL.

## Global Constraints

- Authorization is server-side: the action calls `requireProfile()` itself.
- Validate the URL with the existing `parseEventUrl` (https only, no credentials, no IP hosts, no `localhost`).
- Outbound requests: HTTPS only, port 443 only, max 3 redirects (each re-validated), 5 s total timeout, 512 KB body cap, `text/html` or `application/xhtml+xml` only, no cookies, no request headers derived from the member, fixed `User-Agent: PaldoLinkPreview/1.0`.
- DNS is resolved by us; every returned address must pass `isBlockedAddress`; the socket connects to the checked address (no second lookup), with SNI and `Host` set to the original hostname.
- All fetched text is untrusted: run through `cleanText`, length-capped (title 120, note 280, location 120), only ever placed in form field values, never rendered as HTML.
- Rate limit: `linkPreview` = 10 per 600 s per member via `checkRateLimit`.
- No logging of the fetched URL query string, response body, or member IP. The app stores no IPs.
- Never fetch anything on page load or on paste. Only on the explicit button press.
- The action is a Server Action, never read during prerender (Cache Components).
- Do not edit applied migrations. This plan adds none.
- Branch `feature/link-prefill` off `main` (approved 2026-11-30). Commits, push and PR each need separate approval.

## Review Focus

- Hostname resolving to a private/loopback/link-local/metadata address, including `::ffff:10.0.0.1` and `169.254.169.254`: refused.
- Redirect from a public page to `http://` or to a private address: refused (each hop re-validated).
- Server that streams forever or sends a huge body: aborted at 512 KB / 5 s.
- Page with no tags, non-HTML content, 403/429, or a login wall: the form shows a calm "fill it in yourself" message and keeps what the member typed.
- Malicious tag content (`<script>`, bidi/zero-width characters, 10 MB title, HTML entities): kept only as cleaned plain text within caps.
- Prefill must never overwrite a field the member already filled in.
- Double-click or rapid repeat presses: the rate limit answers, no crash.

---

## File Structure

| File | Responsibility |
|---|---|
| `lib/events/preview/address.ts` | `isBlockedAddress(ip)`: pure IP policy |
| `lib/events/preview/parse.ts` | `parsePreview(html, tz)`: pure tag scanner and JSON-LD reader |
| `lib/events/preview/fetch.ts` | `fetchHtml(url, deps?)`: hardened HTTP GET with injectable DNS and transport |
| `lib/events/preview/index.ts` | `fetchLinkPreview(rawUrl, timezone, deps?)`: validate, fetch, parse |
| `lib/rate-limit/index.ts` | add `linkPreview` budget |
| `app/share/actions.ts` | `previewEventLinkAction(url, timezone)` |
| `components/site/link-prefill.tsx` | client button, live status, fills empty inputs |
| `components/site/event-form.tsx` | optional `prefill` prop renders the button under the link field |
| `app/share/page.tsx` | turns `prefill` on for the share form only (not the edit form) |
| `tests/unit/link-preview.test.ts` | unit tests for address, parse, fetch, index |
| `CLAUDE.md`, `docs/product-plan.md`, `docs/context.md` | rule change and handoff |

---

### Task 1: Branch and address policy

**Files:**
- Create: `lib/events/preview/address.ts`
- Test: `tests/unit/link-preview.test.ts`

**Interfaces:**
- Produces: `isBlockedAddress(ip: string): boolean` (true for anything not a public unicast address; also true for strings that are not valid IPs)

- [ ] **Step 1:** Create branch `feature/link-prefill` from `main` (`git switch -c feature/link-prefill`). The three uncommitted doc files travel with it; do not commit them.
- [ ] **Step 2: Write failing tests** `describe("isBlockedAddress")`. Blocked: `127.0.0.1`, `10.1.2.3`, `172.16.0.1`, `172.31.255.255`, `192.168.1.1`, `169.254.169.254`, `100.64.0.1`, `0.0.0.0`, `224.0.0.1`, `255.255.255.255`, `::1`, `::`, `fe80::1`, `fc00::1`, `fd12::1`, `::ffff:10.0.0.1`, `::ffff:7f00:1`, `64:ff9b::a00:1`, `not-an-ip`. Allowed: `93.184.216.34`, `172.15.0.1`, `172.32.0.1`, `2606:4700:4700::1111`.
- [ ] **Step 3:** Run `pnpm vitest run tests/unit/link-preview.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 4:** Implement `isBlockedAddress` with `node:net` `isIP`; IPv4 ranges per the RFC 6890 special-purpose list; for IPv6 expand and block `::`, `::1`, `fc00::/7`, `fe80::/10`, `ff00::/8`, and check the embedded IPv4 for IPv4-mapped (`::ffff:0:0/96`) and NAT64 (`64:ff9b::/96`).
- [ ] **Step 5:** Run the test file. Expected: PASS.

### Task 2: Tag and JSON-LD parser

**Files:**
- Create: `lib/events/preview/parse.ts`
- Test: `tests/unit/link-preview.test.ts`

**Interfaces:**
- Consumes: `cleanText` from `lib/validation/event`; `utcToZonedLocal` from `lib/events/time`
- Produces: `type LinkPreview = { title?: string; note?: string; startsAt?: string; endsAt?: string; location?: string }` where `startsAt`/`endsAt` are `YYYY-MM-DDTHH:mm` in the requested timezone; `parsePreview(html: string, timezone: string): LinkPreview`

- [ ] **Step 1: Write failing tests.** Title from `og:title`, then `twitter:title`, then `<title>`. Note from `og:description`, clipped to 280. Entities decoded (`&amp;`, `&#39;`). Attribute order and quote styles (`property` before or after `content`, single, double, unquoted). Only the first 512 KB is read. JSON-LD `Event` (also inside `@graph` and arrays): `2026-12-05T18:00:00+08:00` with `Asia/Manila` gives `2026-12-05T18:00`. A `startDate` with no offset, or date-only, is ignored (never guessed). `location` from `location.name` (string or Place), clipped to 120. Script/style content and HTML comments are ignored. `<b>x</b><script>alert(1)</script>` in a title comes back as plain text with tags stripped. Invalid JSON-LD does not throw. Empty or garbage input returns `{}`.
- [ ] **Step 2:** Run tests. Expected: FAIL.
- [ ] **Step 3:** Implement a bounded scanner: look inside `<head>` (or the first 512 KB if there is no `</head>`); regex over `<meta ...>` tags and `<script type="application/ld+json">` blocks; one attribute regex handling `"`, `'` and unquoted values; entity decoding with a small table plus numeric references; every returned string passes `cleanText` and is capped.
- [ ] **Step 4:** Run tests. Expected: PASS.

### Task 3: Hardened fetcher

**Files:**
- Create: `lib/events/preview/fetch.ts`
- Test: `tests/unit/link-preview.test.ts`

**Interfaces:**
- Consumes: `isBlockedAddress` (Task 1)
- Produces:
  - `type FetchFailure = "blocked" | "unreachable" | "not_html" | "too_large" | "too_many_redirects" | "bad_status"`
  - `type FetchDeps = { resolve(host: string): Promise<string[]>; request(opts: { url: URL; address: string; signal: AbortSignal }): Promise<{ status: number; location?: string; contentType?: string; body: AsyncIterable<Uint8Array> }> }`
  - `fetchHtml(url: string, deps?: FetchDeps): Promise<{ ok: true; html: string; finalUrl: string } | { ok: false; reason: FetchFailure }>`

- [ ] **Step 1: Write failing tests with fake `deps`.** Public host fetched and decoded as UTF-8. Host resolving to any blocked address (even if another is public) gives `blocked` and `request` is never called. A 301 to a public https URL is followed, re-resolved and re-validated. Redirect to `http://`, to another port, to a blocked address, or a 4th redirect is refused. Relative `Location` resolves against the current URL. Body over 512 KB gives `too_large`. `content-type: image/png` gives `not_html`. Status 403/404/429/5xx gives `bad_status`. A request that never ends is aborted by the 5 s overall deadline (fake timers). The address passed to `request` is the one that was checked.
- [ ] **Step 2:** Run tests. Expected: FAIL.
- [ ] **Step 3:** Implement the loop (max 3 redirects, one `AbortController` for the whole call, 5 s). Default `resolve` uses `dns.promises.lookup(host, { all: true })`. Default `request` uses `https.request` with `lookup: (_h, _o, cb) => cb(null, address, family)` so the socket connects to the checked address, `servername` and `Host` set to the hostname, port 443, headers `User-Agent`, `Accept: text/html,application/xhtml+xml`, `Accept-Encoding: identity`, no cookies.
- [ ] **Step 4:** Run tests. Expected: PASS.

### Task 4: Preview service

**Files:**
- Create: `lib/events/preview/index.ts`
- Test: `tests/unit/link-preview.test.ts`

**Interfaces:**
- Consumes: `parseEventUrl`, `fetchHtml`, `parsePreview`, `isValidTimeZone`
- Produces: `type PreviewResult = { ok: true; preview: LinkPreview } | { ok: false; reason: "invalid_link" | "unavailable" | "nothing_found" }`; `fetchLinkPreview(rawUrl: string, timezone: string, deps?: FetchDeps): Promise<PreviewResult>`

- [ ] **Step 1: Write failing tests.** Invalid URL gives `invalid_link` with no fetch. Invalid timezone falls back to `Asia/Manila`. Any `FetchFailure` gives `unavailable`. A fetch with no usable fields gives `nothing_found`. Success returns the parsed fields. The URL fetched is the normalized `parseEventUrl` result (tracking params stripped).
- [ ] **Step 2:** Run tests. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run tests. Expected: PASS.

### Task 5: Rate limit and Server Action

**Files:**
- Modify: `lib/rate-limit/index.ts` (add `linkPreview: { max: 10, windowSeconds: 600 }` to `RATE_LIMITS`)
- Modify: `app/share/actions.ts`
- Test: extend the rate-limit integration test in `tests/integration/`

**Interfaces:**
- Consumes: `fetchLinkPreview`, `checkRateLimit(profile.id, "linkPreview")`, `requireProfile`
- Produces: `previewEventLinkAction(url: string, timezone: string): Promise<{ ok: true; preview: LinkPreview } | { ok: false; message: string }>`. Messages: invalid link "That link isn't valid. It should start with https://"; rate limited "You've used link fill a lot. Please wait a few minutes."; unavailable or nothing found "We couldn't read details from that page. Please fill them in yourself."

- [ ] **Step 1:** Add the budget and a failing DB integration test (`pnpm test:db`, dev project only): the 11th call in a window returns the rate-limited message.
- [ ] **Step 2:** Implement the action: `requireProfile()` first, then the rate limit, then `fetchLinkPreview`. Never throw raw errors to the client.
- [ ] **Step 3:** Run `pnpm typecheck` and the new tests. Expected: PASS.

### Task 6: Form button

**Files:**
- Create: `components/site/link-prefill.tsx` (`"use client"`)
- Modify: `components/site/event-form.tsx` (new optional prop `prefill?: boolean`, default false; renders `<LinkPrefill />` under the link field)
- Modify: `app/share/page.tsx` (pass `prefill`)
- Test: `tests/e2e/link-prefill.spec.ts` (Playwright, action stubbed, no real network)

**Interfaces:**
- Consumes: `previewEventLinkAction`
- Produces: `<LinkPrefill />` reads the `url` and `timezone` inputs from its parent form, calls the action, writes `title`, `note`, `startsAt`, `endsAt`, `location` only where the input is empty, and announces the result in an `aria-live="polite"` region.

- [ ] **Step 1:** Write the E2E test (red): button fills empty title, note and start; leaves a typed title alone; shows "Details came from the link. Check them before submitting."; shows the failure message; button disabled while pending; the edit page has no button.
- [ ] **Step 2:** Implement. **Step 3:** Run `pnpm test:e2e -- link-prefill`. Expected: PASS. Check keyboard use and visible focus by hand.

### Task 7: Docs, verification, review

**Files:**
- Modify: `CLAUDE.md` (replace "No server-side fetching of user-submitted URLs in v1" with "Only `lib/events/preview/` may fetch a user-submitted URL, for form prefill; `/go` uses only the stored URL"), `docs/product-plan.md` (§6.2, §11, change log), `docs/context.md`, `docs/launch-checklist.md` (add: try one real Luma and one Meetup link on staging)

- [ ] **Step 1:** Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:db` (dev project), `pnpm test:e2e`, `pnpm build`. Report each as passed, failed or skipped, honestly.
- [ ] **Step 2:** Independent read-only security review of `lib/events/preview/**` and the action (SSRF, DNS rebinding, redirects, size and time limits, parser, rate limit, output handling). Fix valid findings, rerun affected checks.
- [ ] **Step 3:** Manual check against real pages on the dev server: one Luma, one Eventbrite, one Facebook event (expected: graceful failure), one non-existent domain, and `https://127.0.0.1/` (rejected before any fetch).
- [ ] **Step 4:** Update the handoff in `docs/context.md`. Stop and ask before commit, push or PR.

## Self-review

- **Spec coverage:** button (T6), hardened fetch (T3), tags and date (T2), rate limit and auth (T5), no storage (no migration), no dependency (stack line), doc rule change (T7), security review (T7), branch (T1). Edit form excluded (T6). Cover image is out of scope (option B).
- **Names consistent:** `LinkPreview`, `FetchDeps`, `FetchFailure`, `PreviewResult`, `isBlockedAddress`, `fetchHtml`, `fetchLinkPreview`, `parsePreview`, `previewEventLinkAction`.
- **Risks:** Vercel serverless may restrict outbound DNS or `https.request` options (verify on staging). Some sites block our user agent (expected, handled by the message). `datetime-local` needs `YYYY-MM-DDTHH:mm`, which `utcToZonedLocal` already produces.
- **Stop conditions:** any need for a dependency, a migration, a change to `/go`, or a change to moderation rules comes back to you first.
