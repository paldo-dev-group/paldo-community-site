# Launch checklist

Work through this top to bottom before sharing the site publicly. Nothing here is done by the app itself.
Items marked **(you)** need an account, a decision, or access only you have.

## 1. Supabase (production project, separate from dev and staging)

- [ ] **(you)** Create a separate production project (and a staging one). Never reuse the dev project.
- [ ] **(you)** Paid plan with daily backups; point-in-time recovery if the budget allows (see `docs/operations.md`).
- [ ] **(you)** Authentication > Sign In / Providers: turn **off** "Allow anonymous sign-ins" and **off** email sign-up. Only Google and GitHub stay on.
- [ ] **(you)** Authentication > URL Configuration: set the Site URL to the production address and list the **exact** redirect URL(s) (`https://<domain>/auth/callback`). No wildcards.
- [ ] **(you)** Create separate Google and GitHub OAuth apps for production and staging, each with its own callback URL. Step by step: `docs/oauth-setup.md`.
- [ ] Apply migrations to the production project (`pnpm db:migrate` with the production `DATABASE_URL`, run from a trusted machine, never from CI logs).
- [ ] Create the storage buckets: `APP_ENV=production CONFIRM_SUPABASE_PROJECT_REF=<production project ref> pnpm db:storage` with the production keys in the environment. The script refuses unless the ref you type matches the URL. Repeat for staging.
- [ ] Confirm every table has Row Level Security enabled and no grants to `anon` or `authenticated` (the DB tests check the public key reads nothing).

## 2. Hosting (Vercel)

Environment variables for **Production** (names only; values come from your dashboards):

| Variable | Notes |
|---|---|
| `APP_ENV` | `production` (a Vercel production deployment refuses to start otherwise) |
| `NEXT_PUBLIC_APP_URL` | `https://<your domain>`, https only |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | production project |
| `SUPABASE_SECRET_KEY` | production secret key. Server only. Never in a `NEXT_PUBLIC_` variable |
| `DATABASE_URL` | **transaction-mode pooler**, port **6543** |
| `DB_POOL_MAX` | small, for example `3` to `5` per instance, so many instances stay under the pooler cap |
| `BACKUP_DATABASE_URL` | not on Vercel. Keep it on the machine that runs backups (port **5432**, session pooler or direct) |

- [x] Release flow: feature → `staging` (own Vercel project, Production Branch `staging`) → `main`. New PRs target `staging`.
- [ ] Preview deployments use the **staging** Supabase project and `APP_ENV=staging`, never production data.
- [ ] Migrations and backups use port 5432; the running app uses 6543.
- [ ] `DEV_SUPABASE_PROJECT_REF` is only for your own machine's `.env.local`. Do not set it in Vercel.
- [ ] A production deploy with a missing or inconsistent setting fails at startup with a message naming the problem (`lib/env.ts`). Check the first deploy's logs.

### Firewall rule for abusive traffic (platform setting, not app code)

The app limits what signed-in members can do (rate limits in Postgres). Anonymous traffic is limited at the platform:

- [~] **(you)** *Created 2026-11-30 in LOG mode (rule `rule_rate_limit_go_api_auth_Ds7FFe`, 60 requests per 60 s per IP, verified with `vercel firewall rules inspect`). Still to do: review Firewall > Activity after a few days, then switch it to enforce.* Vercel dashboard > Firewall > add a rule: for paths starting with `/go`, `/api` and `/auth` (sign-in), **rate limit** to a modest number of requests per minute per IP (for example 60 per minute), action "Too Many Requests". Start in "log" mode for a few days, check it blocks nothing real, then switch it to enforce.
- [ ] **(you)** Turn on Vercel's Attack Challenge Mode only if you are actually under attack.

The app deliberately stores no IP addresses; the platform does this part.

## 3. People and content

- [ ] **(you)** At least **two moderators** named and trained (so a moderator never has to approve their own event). Make yourself an admin; admins can suspend members at `/moderation/members`.
- [ ] **(you)** Create the production announcement destination (the Paldo Events WhatsApp group) with environment `production`. Never post staging or test messages to it.
- [ ] **(you)** Approve or edit the community guidelines (plan decision D6), then confirm D8, D9, D12, D13 in plan §17.
- [ ] **(you)** Legal pages: replace the draft wording, add the real contact email and organizer name, have them approved, then set `LEGAL_IS_DRAFT = false` in `components/site/legal.tsx`.
- [ ] **(you) Blocker for event covers:** the legal pages need a real takedown contact email before covers go live (copied covers are credited, but a rights holder must be able to reach you). Also approve the new "Cover images" rule in the guidelines.
- [ ] **(you)** Covers: apply migrations `0007` and `0008` and run `pnpm db:storage` (creates the `event-covers` bucket) on **staging**, then **production**. Then try real Luma and Meetup links on staging and check the cover, the credit line, and moderator removal.
- [ ] Review who in the group may share events and whether any members should get "publish directly".

## 4. Backups and recovery

- [ ] Run the **restore test on staging** with real-sized data (the Slice 4 test was only on a nearly empty dev project): `docs/operations.md` section 4.
- [ ] Put a weekly `pnpm backup:db` and `pnpm backup:storage` on a calendar or scheduler, with copies stored somewhere private and encrypted.
- [ ] Decide who gets error alerts and how production logs are watched (logs contain no member data by design).

## 5. Final checks on the live site

- [ ] Sign in with Google and with GitHub; finish onboarding; share an event; approve it; post the announcement from the share queue.
- [ ] On **staging**, press "Fill from link" on the share form with one real Luma link and one real Meetup link (and a Facebook event to see the graceful failure). Confirms Vercel allows the outbound request and the fetcher reads real pages.
- [ ] Mark Going; post a recap with a photo; report it; hide it as a moderator.
- [ ] Download the calendar file (`/calendar.ics`); open `/sitemap.xml` and `/robots.txt`.
- [ ] Delete a throwaway test account from **Settings > Account and deletion** and confirm the profile, photos and recaps are gone and the shared event stays without a name.
- [ ] Suspend and reinstate a test member from `/moderation/members`.
- [ ] Open the site on a phone and with a keyboard only; focus is always visible.
