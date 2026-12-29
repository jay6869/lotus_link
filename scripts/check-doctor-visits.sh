#!/usr/bin/env bash
# Runs every migration on a throwaway Postgres on this computer, then scripts/check-doctor-visits.sql.
# Never touches the real database. Needs Postgres 15 or newer installed; not as root.
#   bash scripts/check-doctor-visits.sh
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
bin="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
dir="$(mktemp -d "${TMPDIR:-/tmp}/lotus-pg.XXXXXX")"
trap '"$bin/pg_ctl" -D "$dir/data" -m immediate stop >/dev/null 2>&1 || true' EXIT
"$bin/initdb" -D "$dir/data" -U postgres -A trust -E UTF8 --locale=C.UTF-8 >/dev/null
"$bin/pg_ctl" -D "$dir/data" -o "-k $dir -c listen_addresses='' -c fsync=off" -l "$dir/log" -w start >/dev/null
run() { "$bin/psql" -h "$dir" -U postgres -d postgres -v ON_ERROR_STOP=1 -q "$@"; }
# What Supabase brings along, in small: roles, auth.uid(), storage tables, and distance without PostGIS.
run <<'SQL'
create role anon; create role authenticated; create role service_role;
create schema auth; create schema storage; create schema extensions;
grant usage on schema auth, extensions to authenticated;
create table auth.users (id uuid primary key, email text, phone text, raw_user_meta_data jsonb default '{}', email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text, owner uuid);
create function storage.foldername(n text) returns text[] language sql immutable as $$ select string_to_array(n, '/') $$;
create domain extensions.geography as text;
create function extensions.st_makepoint(x double precision, y double precision) returns text language sql immutable as $$ select x || ' ' || y $$;
create function extensions.st_setsrid(g text, s int) returns text language sql immutable as $$ select g $$;
create function extensions.st_distance(a text, b text) returns double precision language sql immutable as $$ select 111000 * sqrt((split_part(a,' ',1)::float - split_part(b,' ',1)::float)^2 + (split_part(a,' ',2)::float - split_part(b,' ',2)::float)^2) $$;
create function extensions.st_dwithin(a text, b text, m double precision) returns boolean language sql immutable as $$ select extensions.st_distance(a, b) <= m $$;
SQL
for f in "$here"/supabase/migrations/*.sql; do
  sed -E 's/^create extension if not exists postgis.*$//; s/geography\(point, 4326\)/geography/g; /using gist/d' "$f" | run --single-transaction >/dev/null 2>"$dir/err" || { echo "In $(basename "$f"):"; cat "$dir/err"; exit 1; }
done
run -At -f "$here/scripts/check-doctor-visits.sql" 2>&1 | grep -vE '^(on|t|f)?$|^\(|^\{'
