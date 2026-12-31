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
-- Resolve in-schema references consistently when moving public to urban_gang.
-- No application SQL runs with this search path. Compare definitions, not OIDs.
SET LOCAL search_path=pg_catalog, :"app_schema";
WITH tables AS (
 SELECT oid,relname,relrowsecurity,relforcerowsecurity FROM pg_class
 WHERE relnamespace=quote_ident(:'app_schema')::regnamespace AND relkind IN ('r','p')
), rules AS (
 SELECT jsonb_build_array('security',relname,relrowsecurity,relforcerowsecurity) AS definition
 FROM tables
 UNION ALL
 SELECT jsonb_build_array('policy',t.relname,p.polcmd,p.polpermissive,
   ARRAY(SELECT CASE WHEN r=0 THEN 'PUBLIC' ELSE pg_get_userbyid(r)::text END
         FROM unnest(p.polroles) r ORDER BY 1),
   pg_get_expr(p.polqual,p.polrelid,false),pg_get_expr(p.polwithcheck,p.polrelid,false))
 FROM tables t JOIN pg_policy p ON p.polrelid=t.oid
 UNION ALL
 SELECT jsonb_build_array('constraint',t.relname,c.contype,c.convalidated,
   pg_get_constraintdef(c.oid,false),
   (SELECT array_agg(g.tgenabled ORDER BY g.tgtype,g.tgenabled)
      FROM pg_trigger g WHERE g.tgconstraint=c.oid)) AS definition
 FROM tables t JOIN pg_constraint c ON c.conrelid=t.oid
 WHERE c.contype IN ('p','u','f','c','x')
 UNION ALL
 -- A standalone partial unique index also guards against duplicate writes.
 SELECT jsonb_build_array('unique',t.relname,i.indisvalid,i.indisready,i.indimmediate,
   i.indnullsnotdistinct,pg_get_expr(i.indpred,i.indrelid,false),
   ARRAY(SELECT pg_get_indexdef(i.indexrelid,n,false)
         FROM generate_series(1,i.indnkeyatts) n ORDER BY n))
 FROM tables t JOIN pg_index i ON i.indrelid=t.oid WHERE i.indisunique
 UNION ALL
 SELECT jsonb_build_array('column',t.relname,a.attname,format_type(a.atttypid,a.atttypmod),
   a.attnotnull,a.attidentity,a.attgenerated)
 FROM tables t JOIN pg_attribute a ON a.attrelid=t.oid
 WHERE a.attnum>0 AND NOT a.attisdropped
)
SELECT 'rule.'||encode(sha256(convert_to(definition::text,'UTF8')),'hex')
FROM rules ORDER BY 1;
ROLLBACK;
