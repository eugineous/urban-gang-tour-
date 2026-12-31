#!/usr/bin/env bash
# Only compare two idle, isolated restores at the same recovery point.
set -euo pipefail
umask 077
if [[ $# != 4 || ! $1 =~ ^[a-zA-Z0-9_-]+$ || ! $3 =~ ^[a-zA-Z0-9_-]+$ ||
      ! $2 =~ ^(public|urban_gang)$ || ! $4 =~ ^(public|urban_gang)$ || ( $1 == "$3" && $2 == "$4" ) ]]; then
 echo 'Usage: compare-postgres-recovery.sh source_service public target_service urban_gang' >&2
 exit 2
fi
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -r -- "$work"' EXIT
inventory(){
 if ! PGSERVICE="$1" psql -X -w -qAt -v app_schema="$2" -f "$here/recovery-compare.sql" 2>/dev/null; then
   echo 'Inventory incomplete. Check service access, required tables, row security and query limits.' >&2
   return 1
 fi
}
inventory "$1" "$2" >"$work/source"
inventory "$3" "$4" >"$work/target"
for report in "$work/source" "$work/target"; do
 if [[ $(head -n1 "$report") != 1 || $(grep -c '^table[.]' "$report") -lt 4 ]]; then
   echo 'Inventory incomplete. No valid application report.' >&2
   exit 1
 fi
done
if ! cmp -s "$work/source" "$work/target"; then
 echo 'Recovery mismatch in table data, integrity rules or sequence state. Keep the candidate offline.' >&2
 exit 1
fi
echo 'Application rows, checked integrity rules and sequence positions match across the two snapshots.'
