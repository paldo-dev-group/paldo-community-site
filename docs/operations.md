# Operations: backups, restore, error tracking

Status of each item is stated plainly. "Verified" means it was run and worked; "Not yet verified" means written but not run.

## 1. What needs backing up

| Data | Where it lives | Backed up by |
|---|---|---|
| App data (events, profiles, attendance, recaps, reports, audit log) | Supabase Postgres, schemas `public` and `drizzle` | `pnpm backup:db` |
| Sign-in accounts (emails, OAuth identities) | Supabase Postgres, `auth.users` and `auth.identities` | `pnpm backup:db` (second file) |
| Profile photos and recap photos | Supabase Storage buckets `avatars`, `recaps` | `pnpm backup:storage` |
| Code, migrations | Git (GitHub) | Git |

Backups contain personal data (emails, photos). They are written owner-only into `./backups/` (git-ignored). Store copies somewhere private and encrypted. Never commit or email them.

## 2. Recommended setup for launch

1. **Production Supabase project on a paid plan with daily backups** (the free tier has limited backups and pauses inactive projects: plan §12.3). Turn on point-in-time recovery if the budget allows.
2. **Plus a weekly off-platform copy** using the two scripts below, so a lost account or deleted project is not the end. Keep at least the last 4.
3. Do the **restore test (section 4) before launch**, then again after any schema-changing slice.

## 3. Taking a backup

Database (needs a PostgreSQL 17 `pg_dump`, matching the Supabase server; older clients refuse to run):

```bash
export BACKUP_DATABASE_URL='postgresql://user:password@host:5432/postgres'   # direct or SESSION pooler, port 5432
# The script splits this into PG* environment variables, so the password never appears in `ps`.
# Use the same pooler user name (for example postgres.<project>) as in your app's connection string.
pnpm backup:db                      # writes ./backups/paldo-app-<time>.dump and paldo-auth-<time>.dump
PG_DUMP=/path/to/pg_dump pnpm backup:db   # if pg_dump 17 is not first on PATH
```

Files (read-only; copies every file in `avatars` and `recaps` keeping folder names):

```bash
pnpm backup:storage                 # writes ./backups/paldo-storage-<time>/<bucket>/<path>
```

Status:
- `backup:storage`: **Verified** against the dev project, including a nested file copied byte-for-byte.
- `backup:db`: **Verified** against the dev project using `pg_dump` 17 from the official `postgres:17` Docker image (`docker run --rm -e BACKUP_DATABASE_URL -v "$PWD/scripts:/s:ro" -v "$PWD/backups:/out" postgres:17 bash /s/backup-db.sh /out`). A local `pg_dump` older than the server (14 vs 17) refuses to run, so use PostgreSQL 17 tools.

## 4. Restore test (do this before launch)

Use a **fresh staging Supabase project**, never production.

1. Create the project. Do not run migrations; the dump contains the tables.
2. Restore accounts first (profiles reference them):
   `pg_restore --no-owner --data-only -d "$TARGET_URL" ./backups/paldo-auth-<time>.dump`
3. Restore app data:
   `pg_restore --no-owner --no-privileges -d "$TARGET_URL" ./backups/paldo-app-<time>.dump`
   Expect exactly one harmless error, `schema "public" already exists`; everything else must restore cleanly.
4. Re-apply the lock-down (a fresh project grants API roles access to new tables, and `--no-privileges` drops our revokes):
   `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;` (the same statement migration `0001` runs)
5. Create the buckets with `pnpm db:storage` against the staging project, then upload the files from `paldo-storage-<time>/` to the same bucket and path. **There is no restore-storage script yet**; write one as part of this test, or upload with the dashboard.
6. Check:
   - row counts match the source for `profiles`, `events`, `recap_posts`, `recap_photos`;
   - `pnpm test:db` passes against the restored project (it proves the public key reads nothing: RLS and grants are intact);
   - a restored recap photo loads through `/api/recap-photos/<id>` while signed in.
7. Record the date, who did it, and what was found at the bottom of this file.

Restore test log:

| Date | By | Result |
|---|---|---|
| 2026-11-30 | Claude Code, local PostgreSQL 17 container (not a Supabase project) | Dev data restored into a throwaway PostgreSQL 17 (auth tables recreated from a schema-only dump, then steps 2 to 4). Row counts equal in all 16 tables; content hashes equal for profiles, destinations and accounts; RLS on for all 13 public tables; no grants for `anon`/`authenticated`; account foreign key intact. **Limits:** the dev data was nearly empty (1 account, 1 profile, 0 events); no Supabase API or storage was involved; `pnpm test:db` and the photo checks were not run. Repeat on a staging Supabase project with realistic data before launch. |

## 5. Error tracking

There is no third-party error service (no new dependency, no account, no data leaving the platform). Instead `instrumentation.ts` logs **one JSON line per failed server request**:

```json
{"level":"error","event":"request_error","name":"Error","message":"(message withheld in production)","digest":"1234","method":"GET","path":"/events/some-slug","routePath":"/events/[slug]","routeType":"render","renderSource":"react-server-components"}
```

- Find them in the host's log search (on Vercel: Project, Logs, search `request_error`). The `digest` matches the one shown in server-side error output for the same failure.
- **Privacy:** no cookies, headers, query strings or request bodies are logged. In production the error **message is withheld too** (it can echo emails, usernames or database query parameters), so a production line has the error name, `digest`, route and method only. Look the failure up by `digest` and route, or reproduce it locally where the message is shown. Covered by `tests/unit/error-logging.test.ts`.
- The sitemap (`/sitemap.xml`) and calendar feed send `s-maxage=300`, and a missing per-event calendar 404 sends `s-maxage=60`, so a CDN (Vercel) absorbs crawler traffic. Without a CDN each request still runs one to two database queries; add rate limiting at the edge if that matters.
- Visitors see `app/error.tsx` (try again) or `app/not-found.tsx`; neither shows technical details.
- **Upgrade path:** if alerts, grouping or release tracking are wanted, add Sentry (or similar) inside `onRequestError` in `instrumentation.ts`. That is a new dependency and an account, so it needs approval first. Scrub the same fields listed above.
- Not covered yet: errors inside Server Actions that are caught and turned into messages, and browser-side errors. Add reporting there if it turns out to matter.

## 6. Before launch (not part of Slice 4 items 1 to 5)

`NEXT_PUBLIC_APP_URL` is **required in production**: the app now throws instead of publishing localhost links in the calendar feed, sitemap and structured data. If `next build` fails with "NEXT_PUBLIC_APP_URL is not set", set it for the environment.

Also tracked in `docs/context.md`: transaction-mode pooler for the app (port 6543) with the session pooler or direct connection kept for backups and migrations; anonymous sign-in and email signup off in every Supabase project; separate staging and production projects and OAuth apps; `APP_ENV` and `NEXT_PUBLIC_APP_URL` set in production.
