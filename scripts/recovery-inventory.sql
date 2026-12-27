-- Use psql -X -v ON_ERROR_STOP=1 -f scripts/recovery-inventory.sql with an
-- approved read-only service. Save output in restricted storage, never Git.
\set ON_ERROR_STOP on
\if :{?app_schema}
\else
\set app_schema public
\endif
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout='20s';
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog;
-- This setting raises an error if RLS would silently filter an exact count.
-- It grants no additional database privileges.
SET LOCAL row_security=off;
-- A missing namespace must never look like a successful empty inventory.
SELECT quote_ident(:'app_schema')::regnamespace AS inspected_schema;
SELECT pg_database_size(current_database()) AS database_bytes;
SELECT relname AS dataset, n_live_tup AS estimated_rows,
       pg_total_relation_size(relid) AS bytes
FROM pg_stat_user_tables WHERE schemaname=:'app_schema'
ORDER BY bytes DESC, dataset;
-- Compare exact counts on isolated restores. Production defaults to estimates.
\if :{?exact}
\if :exact
SELECT format('SELECT %L AS dataset, count(*) AS rows FROM %I.%I',relname,schemaname,relname)
FROM pg_stat_user_tables WHERE schemaname=:'app_schema' ORDER BY relname
\gexec
SELECT status,count(*) AS orders,sum(total::bigint) AS recorded_total
FROM :"app_schema".orders GROUP BY status ORDER BY status;
SELECT count(*) AS tickets,count(*) FILTER (WHERE o.id IS NULL) AS orphan_tickets
FROM :"app_schema".tickets t LEFT JOIN :"app_schema".orders o ON t.order_id=o.id;
SELECT count(*) AS payment_attempts,
 count(*) FILTER (WHERE o.id IS NULL) AS orphan_attempts,
 count(*) FILTER (WHERE a.total IS DISTINCT FROM o.total) AS totals_for_review
FROM :"app_schema".paystack_checkout_attempts a LEFT JOIN :"app_schema".orders o ON a.order_id=o.id;
\endif
\endif
ROLLBACK;
