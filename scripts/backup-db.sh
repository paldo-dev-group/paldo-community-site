#!/usr/bin/env bash
# Logical backup of the app's database (read-only). Run: pnpm backup:db [output-dir]
#
# Needs BACKUP_DATABASE_URL = the DIRECT or SESSION-pooler connection string (port 5432).
# The transaction pooler (port 6543) cannot be used by pg_dump.
# pg_dump must be the same major version as the server or newer (Supabase currently runs 17).
# Override the binary with PG_DUMP=/path/to/pg_dump.
#
# Backups contain personal data: they are written with owner-only permissions. The default ./backups is
# git-ignored; if you pass another folder, make sure it is outside the repository. Keep them private and
# encrypted. Never commit them.
set -euo pipefail

: "${BACKUP_DATABASE_URL:?Set BACKUP_DATABASE_URL (direct or session pooler, port 5432). See docs/operations.md.}"

PG_DUMP="${PG_DUMP:-pg_dump}"
PG_RESTORE="${PG_RESTORE:-pg_restore}"
OUT="${1:-./backups}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"

# Hand the connection details to pg_dump through environment variables, NOT on its command line,
# so the password never shows up in the process list (`ps`) for other users on the machine.
re='^postgres(ql)?://([^:@/]+)(:([^@]*))?@([^:/]+)(:([0-9]+))?/([^?]*)(\?(.*))?$'
if [[ ! "$BACKUP_DATABASE_URL" =~ $re ]]; then
  echo "BACKUP_DATABASE_URL is not a postgresql://user:password@host:port/database URL" >&2
  exit 2
fi
export PGUSER="${BASH_REMATCH[2]}"
export PGPASSWORD="$(printf '%b' "${BASH_REMATCH[4]//%/\\x}")" # percent-decoded
export PGHOST="${BASH_REMATCH[5]}"
export PGPORT="${BASH_REMATCH[7]:-5432}"
export PGDATABASE="${BASH_REMATCH[8]:-postgres}"
if [[ "${BASH_REMATCH[10]:-}" =~ sslmode=([a-z-]+) ]]; then export PGSSLMODE="${BASH_REMATCH[1]}"; fi
unset BACKUP_DATABASE_URL

umask 077
mkdir -p "$OUT"

APP_FILE="$OUT/paldo-app-$STAMP.dump"
AUTH_FILE="$OUT/paldo-auth-$STAMP.dump"

# A failed run must not leave half-written (and personal) files behind.
ok=0
cleanup() { if [ "$ok" != 1 ]; then rm -f "$APP_FILE" "$AUTH_FILE"; echo "Backup failed: partial files removed." >&2; fi; }
trap cleanup EXIT

# 1. App data: the public schema plus drizzle's migration bookkeeping.
"$PG_DUMP" --format=custom --no-owner --no-privileges \
  --schema=public --schema=drizzle \
  --file "$APP_FILE"

# 2. Sign-in accounts (profiles.id references auth.users, so restore this first).
"$PG_DUMP" --format=custom --no-owner --no-privileges --data-only \
  --table=auth.users --table=auth.identities \
  --file "$AUTH_FILE"

# 3. Prove the files are readable archives.
"$PG_RESTORE" --list "$APP_FILE" > /dev/null
"$PG_RESTORE" --list "$AUTH_FILE" > /dev/null
ok=1

echo "Wrote:"
ls -lh "$APP_FILE" "$AUTH_FILE" | awk '{print "  " $5 "  " $9}'
