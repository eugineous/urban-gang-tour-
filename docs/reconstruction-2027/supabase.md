# Urban Gang Tour database handover

The default database is still Neon. The new PostgreSQL driver is opt-in. It never retries a failed payment or order on another database. Only the application server gets SQL credentials. Keep the app schema out of the public API.

## Disposable local setup

1. Install Node 24, Docker and psql. Run `npm ci`, then `npx supabase start`. Use `npx supabase status` privately to confirm the local database port. Never publish the status output.
2. On an empty local project, run `npx supabase db schema declarative sync -f urban_gang --apply --fail-on-destructive`. Confirm the private schema exists. For isolated PostgreSQL 17 tests without Docker, create the two NOLOGIN roles anon and authenticated first, then apply supabase/schemas/urban_gang.sql directly with psql.
3. Connect psql to the local postgres database as its administrator. Run `\i supabase/local-access.sql` once and set the local password with `\password urban_gang_app`. Use this dedicated login only. For an empty, disposable test instance on port 55329, also run `\i scripts/fixtures/supabase-probe.sql` once. Never install that fixture remotely.
4. In the ignored .env.local file set DATABASE_PROVIDER=supabase and SUPABASE_DB_URL to `postgresql://urban_gang_app:<encoded-password>@127.0.0.1:54322/postgres`, substituting the correct port and percent-encoded password. Set URBAN_NEWS_ENABLED=false. Keep SESSION_SECRET private. The existing account system stays in place.
5. Run `npm run dev`. Use the existing super-admin setup action for a new isolated database. Check /api/site-data/events and /api/site-data/products. A successful empty response only confirms the query works.

For the integration suite use a disposable local database on port 55329 with the local-only password fixture. Run `TOUR_LOCAL_DB_TEST=1 npx vitest run __tests__/supabase-connection.test.ts`. The intentional division-by-zero diagnostic tests that failed schema changes roll back.

## Hosted migration gates

The read-only management check found zero public tables and zero migrations. Review grants on public.rls_auto_enable() while preserving the ensure_rls event trigger. Recheck for changes before any migration. Obtain approval before writing to the hosted project.

Recover and inventory the source first. Restore a protected backup into an isolated environment and compare counts, IDs, references, totals and foreign keys for bookings, events, accounts, orders, payments, tickets, inventory and permissions. Never migrate sample data as customer history. Review server role ownership and privileges, verify SSL and schema resolution with the project pooler, then verify the deployed Worker uses this driver. Freeze writes and reconcile the final delta before cutover. Keep a rollback snapshot and reconcile new writes before any reversal. No simultaneous writes or automatic failover. Free plans have storage and throughput limits.
