#!/usr/bin/env bash
# Disposable Unix-socket-only rehearsal. Never accepts a database connection.
set -euo pipefail
umask 077
[[ $# == 0 && $EUID != 0 ]] || exit 2
for key in "${!PG@}"; do unset "$key"; done
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d /tmp/tour-restore.XXXXXXXX)
export TMPDIR=$work HOME=$work PGSERVICEFILE="$work/services"
cleanup(){
 if [[ -f "$work/db/postmaster.pid" ]]; then
   pg_ctl -D "$work/db" -m fast -w stop >/dev/null || return
 fi
 rm -r -- "$work"
}
trap cleanup EXIT
initdb -D "$work/db" --no-locale -E UTF8 -A trust -U postgres >/dev/null
pg_ctl -D "$work/db" -l "$work/server.log" -o "-F -c listen_addresses='' -k $work" -w start >/dev/null
sql(){ psql -X -qAt -v ON_ERROR_STOP=1 -h "$work" -U postgres -d "$1" -c "$2"; }
[[ $(sql postgres "select current_setting('listen_addresses')||'|'||current_setting('unix_socket_directories')") == "|$work" ]]
for db in original restored; do
 sql postgres "CREATE DATABASE $db"
 printf '[%s]\nhost=%s\nuser=postgres\ndbname=%s\n' "$db" "$work" "$db" >>"$PGSERVICEFILE"
done
sql original "CREATE TABLE orders(id serial PRIMARY KEY, total integer NOT NULL, status text);
 INSERT INTO orders(total,status) SELECT i*100,CASE WHEN i%2=0 THEN 'paid' ELSE 'pending' END FROM generate_series(1,200) i;
 CREATE TABLE tickets(id serial PRIMARY KEY,order_id integer UNIQUE REFERENCES orders(id));
 INSERT INTO tickets(order_id) SELECT id FROM orders WHERE status='paid';
 CREATE TABLE paystack_checkout_attempts(id text PRIMARY KEY,order_id integer UNIQUE REFERENCES orders(id),total integer);
 INSERT INTO paystack_checkout_attempts SELECT 'attempt-'||id,id,total FROM orders;
 CREATE UNIQUE INDEX active_attempt ON paystack_checkout_attempts (lower(id)) WHERE total>0;
 CREATE TABLE gallery_photos(id integer PRIMARY KEY,published boolean);
 ALTER TABLE gallery_photos ENABLE ROW LEVEL SECURITY;
 CREATE POLICY visible_photos ON gallery_photos FOR SELECT USING (published);
 INSERT INTO gallery_photos SELECT i,true FROM generate_series(1,10000) i;
 CREATE TABLE admin_credentials(id text PRIMARY KEY,password_hash text);
 INSERT INTO admin_credentials VALUES ('owner','fixture-only');
 CREATE TABLE permissions(scope text PRIMARY KEY);
 INSERT INTO permissions VALUES ('fixture');"
openssl req -x509 -newkey rsa:3072 -nodes -days 1 -subj /CN=disposable-test -keyout "$work/key" -out "$work/cert" 2>/dev/null
export PGSERVICE=original
bash "$here/postgres-recovery.sh" backup "$work/backup" "$work/cert"
if bash "$here/postgres-recovery.sh" backup "$work/backup" "$work/cert" 2>/dev/null; then exit 1; fi
# Never let the destination accidentally be the source, even when the caller
# provides the current database name as the confirmation.
export UGT_RESTORE_EXPECTED_DB=original
if PGSERVICE=original bash "$here/postgres-recovery.sh" restore "$work/backup" "$work/cert" "$work/key" 2>/dev/null; then exit 1; fi
export PGSERVICE=restored
export UGT_RESTORE_EXPECTED_DB=wrong_database
if bash "$here/postgres-recovery.sh" restore "$work/backup" "$work/cert" "$work/key" 2>/dev/null; then exit 1; fi
export UGT_RESTORE_EXPECTED_DB=restored
sql restored "CREATE SCHEMA existing_application"
if bash "$here/postgres-recovery.sh" restore "$work/backup" "$work/cert" "$work/key" 2>/dev/null; then exit 1; fi
sql restored "DROP SCHEMA existing_application; CREATE SEQUENCE public.decoy"
if bash "$here/postgres-recovery.sh" restore "$work/backup" "$work/cert" "$work/key" 2>/dev/null; then exit 1; fi
sql restored "DROP SEQUENCE public.decoy"
bash "$here/postgres-recovery.sh" restore "$work/backup" "$work/cert" "$work/key"
for db in original restored; do
 PGSERVICE=$db psql -X -qAt -v ON_ERROR_STOP=1 -v exact=1 -f "$here/recovery-inventory.sql" >"$work/$db.inventory"
 grep -qx '200|0|0' "$work/$db.inventory"
 grep -qx '100|0' "$work/$db.inventory"
done
check="SELECT count(*),sum(total),count(t.id),count(*) FILTER (WHERE (status='paid') IS DISTINCT FROM (t.id IS NOT NULL)),(SELECT scope FROM permissions),(SELECT last_value FROM orders_id_seq) FROM orders o LEFT JOIN tickets t ON t.order_id=o.id"
before=$(sql original "$check")
after=$(sql restored "$check")
[[ "$before" == '200|2010000|100|0|fixture|200' && "$before" == "$after" ]]
# Only the disposable restored database changes. Exercise the private namespace
# with a decoy in public to catch unqualified reads or misplaced inventory.
sql restored "CREATE SCHEMA urban_gang;
 ALTER TABLE public.gallery_photos SET SCHEMA urban_gang;
 ALTER TABLE public.orders SET SCHEMA urban_gang;
 ALTER TABLE public.tickets SET SCHEMA urban_gang;
 ALTER TABLE public.paystack_checkout_attempts SET SCHEMA urban_gang;
 ALTER TABLE public.admin_credentials SET SCHEMA urban_gang;
 ALTER TABLE public.permissions SET SCHEMA urban_gang;
 CREATE TABLE public.decoy(id integer);"
inventory(){ PGSERVICE=restored psql -X -qAt -v app_schema="$1" -v exact=1 -f "$here/recovery-inventory.sql"; }
inventory urban_gang >"$work/private.inventory"
grep -qx 'urban_gang' "$work/private.inventory"
grep -qx 'orders|200' "$work/private.inventory"
grep -qx '200|0|0' "$work/private.inventory"
grep -qx '100|0' "$work/private.inventory"
if grep -q 'decoy' "$work/private.inventory"; then exit 1; fi
if inventory missing >/dev/null 2>&1; then exit 1; fi
compare(){ bash "$here/compare-postgres-recovery.sh" original public restored urban_gang; }
compare
expect_difference(){
 if compare >"$work/output" 2>"$work/difference"; then exit 1; fi
 grep -q 'Recovery mismatch' "$work/difference"
}
# Identical data can still permit invalid future writes after a partial restore.
sql restored "ALTER TABLE urban_gang.gallery_photos DISABLE ROW LEVEL SECURITY;"
expect_difference
sql restored "ALTER TABLE urban_gang.gallery_photos ENABLE ROW LEVEL SECURITY;
 ALTER POLICY visible_photos ON urban_gang.gallery_photos USING (true);"
expect_difference
sql restored "ALTER POLICY visible_photos ON urban_gang.gallery_photos USING (published);"
compare
echo 'Disabled gallery row security and broadened photo visibility detected.'
sql restored "DROP INDEX urban_gang.active_attempt;"
expect_difference
sql restored "CREATE UNIQUE INDEX active_attempt ON urban_gang.paystack_checkout_attempts (lower(id)) WHERE total>0;"
compare
sql restored "ALTER TABLE urban_gang.tickets DROP CONSTRAINT tickets_order_id_fkey;"
expect_difference
sql restored "ALTER TABLE urban_gang.tickets ADD FOREIGN KEY(order_id) REFERENCES urban_gang.orders(id) NOT VALID;"
expect_difference
sql restored "ALTER TABLE urban_gang.tickets VALIDATE CONSTRAINT tickets_order_id_fkey;"
compare
sql restored "ALTER TABLE urban_gang.orders ALTER COLUMN total DROP NOT NULL;"
expect_difference
sql restored "ALTER TABLE urban_gang.orders ALTER COLUMN total SET NOT NULL;"
compare
echo 'Missing payment index, missing or unvalidated ticket relationship and nullable order total detected.'
# No change to totals, row counts, or foreign key validity.
sql restored "UPDATE urban_gang.paystack_checkout_attempts SET id='wrong-reference' WHERE order_id=1;"
expect_difference
sql restored "UPDATE urban_gang.paystack_checkout_attempts SET id='attempt-1' WHERE order_id=1;
 UPDATE urban_gang.gallery_photos SET published=false WHERE id=9999;"
expect_difference
sql restored "UPDATE urban_gang.gallery_photos SET published=true WHERE id=9999;"
compare
sql restored "UPDATE urban_gang.tickets SET id=-id WHERE id IN (1,2);
 UPDATE urban_gang.tickets SET id=3+id WHERE id<0;"
expect_difference
sql restored "UPDATE urban_gang.tickets SET id=-id WHERE id IN (1,2);
 UPDATE urban_gang.tickets SET id=3+id WHERE id<0;
 UPDATE urban_gang.permissions SET scope='wrong';"
expect_difference
sql restored "UPDATE urban_gang.permissions SET scope='fixture';
 ALTER SEQUENCE urban_gang.orders_id_seq RESTART WITH 200;"
expect_difference
sql restored "SELECT setval('urban_gang.orders_id_seq',200,true)" >/dev/null
compare
sql restored "UPDATE urban_gang.paystack_checkout_attempts SET total=total+1 WHERE order_id=1"
inventory urban_gang >"$work/mismatch.inventory"
grep -qx '200|0|1' "$work/mismatch.inventory"
sql restored "CREATE ROLE limited_reader;
 GRANT USAGE ON SCHEMA urban_gang TO limited_reader;
 GRANT SELECT ON ALL TABLES IN SCHEMA urban_gang TO limited_reader;
 ALTER TABLE urban_gang.orders ENABLE ROW LEVEL SECURITY;
 CREATE POLICY partial_orders ON urban_gang.orders FOR SELECT TO limited_reader USING (id < 10);"
if PGOPTIONS='-c role=limited_reader' inventory urban_gang >"$work/limited.inventory" 2>"$work/limited.error"; then exit 1; fi
grep -q 'row-level security' "$work/limited.error"
sql original "GRANT SELECT ON ALL TABLES IN SCHEMA public TO limited_reader;
 GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO limited_reader;"
if PGOPTIONS='-c role=limited_reader' compare >"$work/output" 2>"$work/error"; then exit 1; fi
grep -q 'incomplete' "$work/error"
echo 'Swapped tickets, changed reference, photo visibility, permission drift and sequence reset detected.'
echo 'Restricted reader rejected. Partial counts cannot pass as a complete inventory.'
echo 'Private schema checks passed. Missing namespace rejected and single payment mismatch detected.'
echo 'Encrypted restore passed. Matched 200 orders, value, 100 tickets, associations, permission row and sequence.'
