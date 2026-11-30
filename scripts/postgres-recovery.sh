#!/usr/bin/env bash
set -euo pipefail
umask 077

usage() {
  printf '%s\n' 'Backup (PGSERVICE identifies the source): postgres-recovery.sh backup /mnt/secondary/ugt-YYYY-MM-DD.pg.cipher recipient.pem' \
    'Restore (PGSERVICE identifies a disposable destination): postgres-recovery.sh restore /mnt/secondary/ugt-YYYY-MM-DD.pg.cipher recipient.pem identity.pem' >&2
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
    [[ $# -eq 4 ]] || usage
    plaintext=$(mktemp)
    trap 'rm -f -- "$plaintext"' EXIT
    openssl cms -decrypt -binary -inform DER -in "$archive" -out "$plaintext" -recip "$certificate" -inkey "$4"
    pg_restore --list "$plaintext" >/dev/null
    pg_restore --dbname="service=$PGSERVICE" --no-password --no-owner --no-acl --single-transaction --exit-on-error "$plaintext"
    ;;
  *) usage ;;
esac
