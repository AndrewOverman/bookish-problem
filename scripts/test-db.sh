#!/usr/bin/env bash
# Runs the Row Level Security tests in supabase/tests against a throwaway local Postgres.
# Needs Postgres 15+ installed (macOS: `brew install postgresql@16`). Set PG_BIN if
# initdb/pg_ctl aren't on your PATH. Nothing touches your real Supabase project.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
bin="${PG_BIN:-}"
if [ -z "$bin" ]; then
  if command -v initdb >/dev/null; then bin="$(dirname "$(command -v initdb)")"
  else bin="$(ls -d /usr/lib/postgresql/*/bin /opt/homebrew/opt/postgresql@*/bin /usr/local/opt/postgresql@*/bin 2>/dev/null | sort -V | tail -1 || true)"
  fi
fi
if [ ! -x "$bin/initdb" ]; then
  echo "Postgres not found. Install it (macOS: brew install postgresql@16) or set PG_BIN." >&2
  exit 1
fi

dir="$(mktemp -d /tmp/bookish-pg.XXXXXX)"
port="${PG_TEST_PORT:-54329}"
run() { "$@"; }
if [ "$(id -u)" = "0" ]; then
  # Postgres refuses to run as root (e.g. in CI containers).
  chown nobody "$dir"
  run() { su nobody -s /bin/sh -c "$(printf '%q ' "$@")"; }
fi
cleanup() { run "$bin/pg_ctl" -D "$dir/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"; }
trap cleanup EXIT

run "$bin/initdb" -D "$dir/data" -A trust -U postgres >/dev/null
run "$bin/pg_ctl" -D "$dir/data" -o "-k $dir -p $port -c listen_addresses=" -l "$dir/log" -w start >/dev/null

psql_() { "$bin/psql" -h "$dir" -p "$port" -U postgres -d postgres -X -q -v ON_ERROR_STOP=1 "$@"; }
psql_ -f "$root/supabase/tests/support/supabase_shim.sql"
for migration in "$root"/supabase/migrations/*.sql; do
  psql_ -f "$migration"
done
status=0
for test in "$root"/supabase/tests/*_test.sql; do
  echo "# $(basename "$test")"
  psql_ -f "$test" 2>&1 | sed 's/^psql:[^:]*:[0-9]*: //; s/^NOTICE:  //' || status=1
done
exit $status
