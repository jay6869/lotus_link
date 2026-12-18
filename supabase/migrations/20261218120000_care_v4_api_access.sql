-- Lotus Link care module, migration 4: let the app reach its tables.
--
-- Supabase projects created after 30 May 2026 (and every project from
-- 30 October 2026) no longer give the app's roles access to new tables on
-- their own: without these grants the app gets "permission denied" for every
-- table. Row level security still decides which rows each person can see or
-- change; these grants only let the API reach the tables at all.
-- https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically
--
-- Safe to run more than once. Any table added later needs its own grant in
-- the same migration that creates it.

grant usage on schema public to anon, authenticated, service_role;

-- Signed-in people: row level security on every table limits what they reach.
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;

-- Signed-out visitors only read the qualification list (sign-up screens).
grant select on public.qualification_types to anon;

-- Functions: signed-in people call the app's functions; nobody else does.
-- (Migrations 1 and 2 did this for their functions; this covers migration 3.)
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;

-- Only the database's own triggers pause a carer.
revoke execute on function public.pause_provider(uuid, text) from authenticated;
