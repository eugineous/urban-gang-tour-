#!/usr/bin/env bash
set -euo pipefail
umask 077

usage() {
  printf '%s\n' 'Backup (PGSERVICE identifies the source): postgres-recovery.sh backup /mnt/secondary/ugt-YYYY-MM-DD.pg.cipher recipient.pem' \
    'Restore (PGSERVICE identifies a disposable destination; UGT_RESTORE_EXPECTED_DB must name it): postgres-recovery.sh restore /mnt/secondary/ugt-YYYY-MM-DD.pg.cipher recipient.pem identity.pem' >&2
  exit 2
}

[[ -n "${PGSERVICE:-}" && $# -ge 3 ]] || usage
operation=$1
archive=$2
certificate=$3
case "$operation" in
  backup)
    [[ $# -eq 3 && ! -e "$archive" ]] || usage
    encrypted=$(mktemp -- "$archive.partial.XXXXXXXX")
    trap 'rm -f -- "$encrypted"' EXIT
    pg_dump --format=custom --no-owner --no-acl --no-password |
      openssl cms -encrypt -binary -aes-256-gcm -stream -outform DER -out "$encrypted" "$certificate"
    chmod 600 -- "$encrypted"
    # Publish atomically without overwriting a backup made by another run.
    ln -- "$encrypted" "$archive"
    ;;
  restore)
    [[ $# -eq 4 && -n "${UGT_RESTORE_EXPECTED_DB:-}" ]] || usage
    # Fail closed before even decrypting the archive. Only a fresh, isolated
    # destination is permitted. The operator must also keep it idle and verify
    # its endpoint outside this check; the check cannot fence other sessions.
    preflight=$(psql -X -qAt --no-password --dbname="service=$PGSERVICE" \
      -v ON_ERROR_STOP=1 -v target_db="$UGT_RESTORE_EXPECTED_DB" <<'SQL'
BEGIN READ ONLY;
SET LOCAL search_path=pg_catalog;
SELECT CASE WHEN current_database() = :'target_db'
 AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_namespace
                 WHERE nspname NOT IN ('pg_catalog','information_schema','public')
                   AND nspname NOT LIKE 'pg_toast%' AND nspname NOT LIKE 'pg_temp_%')
 AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c
                 JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
                 WHERE n.nspname='public')
 AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p
                 JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
                 WHERE n.nspname='public')
 AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_type t
                 JOIN pg_catalog.pg_namespace n ON n.oid=t.typnamespace
                 WHERE n.nspname='public')
 AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname<>'plpgsql')
 THEN 1 ELSE 0 END;
COMMIT;
SQL
    ) || { echo 'Restore blocked: destination preflight failed.' >&2; exit 1; }
    [[ "$preflight" == 1 ]] || { echo 'Restore blocked: destination identity or emptiness not verified.' >&2; exit 1; }
    plaintext=$(mktemp)
    trap 'rm -f -- "$plaintext"' EXIT
    openssl cms -decrypt -binary -inform DER -in "$archive" -out "$plaintext" -recip "$certificate" -inkey "$4"
    pg_restore --list "$plaintext" >/dev/null
    pg_restore --dbname="service=$PGSERVICE" --no-password --no-owner --no-acl --single-transaction --exit-on-error "$plaintext"
    ;;
  *) usage ;;
esac
