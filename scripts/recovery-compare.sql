-- Internal input for compare-postgres-recovery.sh. Never log the raw output.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path=pg_catalog;
SET LOCAL row_security=off;
SET LOCAL statement_timeout='120s';
SET LOCAL lock_timeout='2s';
SET LOCAL timezone='UTC';
SET LOCAL datestyle='ISO, YMD';
SET LOCAL intervalstyle='iso_8601';
SET LOCAL bytea_output='hex';
SET LOCAL extra_float_digits=3;
-- Reject an empty or incomplete application even if both inputs are identical.
SELECT 1 / (count(*)=4)::int FROM pg_class
WHERE relnamespace=quote_ident(:'app_schema')::regnamespace
 AND relkind IN ('r','p')
 AND relname IN ('orders','tickets','paystack_checkout_attempts','admin_credentials');
-- Include empty tables. Identify datasets with encoded names to prevent an
-- unusual identifier from introducing record separators in the comparison.
SELECT format($sql$
 SELECT %L, count(*), encode(sha256(convert_to(string_agg(batch_hash, '' ORDER BY page),'UTF8')),'hex')
 FROM (
   SELECT page,encode(sha256(string_agg(row_hash,''::bytea ORDER BY row_hash)),'hex') AS batch_hash
   FROM (
     SELECT row_hash,(row_number() OVER (ORDER BY row_hash)-1)/4096 AS page
     FROM (
       SELECT sha256(convert_to(to_jsonb(t)::text,'UTF8')) AS row_hash FROM ONLY %I.%I AS t
     ) rows_to_check
   ) ordered_rows GROUP BY page
 ) batches
$sql$, 'table.'||encode(convert_to(relname,'UTF8'),'hex'), :'app_schema',relname)
FROM pg_class WHERE relnamespace=quote_ident(:'app_schema')::regnamespace
 AND relkind IN ('r','p') ORDER BY relname COLLATE "C"
\gexec
-- Sequences are outside MVCC. Both restore copies must stay idle.
SELECT format('SELECT %L,last_value,is_called FROM %I.%I',
 'sequence.'||encode(convert_to(relname,'UTF8'),'hex'), :'app_schema', relname)
FROM pg_class WHERE relnamespace=quote_ident(:'app_schema')::regnamespace
 AND relkind='S' ORDER BY relname COLLATE "C"
\gexec
ROLLBACK;
