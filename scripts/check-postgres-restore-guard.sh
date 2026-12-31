#!/usr/bin/env bash
set -euo pipefail
umask 077
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/bin"
export FIXTURE="$work" PGSERVICE=fixture PATH="$work/bin:$PATH"
cat > "$work/bin/openssl" <<'MOCK'
#!/usr/bin/env bash
printf 'decrypt\n' >>"$FIXTURE/log"
while (($#)); do
  if [[ "$1" == -out ]]; then printf 'fixture' >"$2"; exit; fi
  shift
done
exit 1
MOCK
cat > "$work/bin/pg_restore" <<'MOCK'
#!/usr/bin/env bash
printf 'pg_restore:%s\n' "$*" >>"$FIXTURE/log"
MOCK
cat > "$work/bin/psql" <<'MOCK'
#!/usr/bin/env bash
cat > "$FIXTURE/query"
printf 'preflight\n' >>"$FIXTURE/log"
case "${FIXTURE_RESULT:-}" in
  ok) printf '1\n';;
  denied) printf '0\n';;
  malformed) printf '1\n0\n';;
  *) exit 1;;
esac
MOCK
chmod +x "$work/bin/"*
touch "$work/archive" "$work/cert" "$work/key"
try_restore(){ bash "$here/postgres-recovery.sh" restore "$work/archive" "$work/cert" "$work/key" >"$work/stdout" 2>"$work/stderr"; }
assert_no_mutation(){
  if grep -q -- '--dbname=' "$work/log"; then echo 'Unexpected restore invoked' >&2; exit 1; fi
}
unset UGT_RESTORE_EXPECTED_DB
: >"$work/log"
if try_restore; then echo 'Missing target confirmation was accepted' >&2; exit 1; fi
assert_no_mutation
export UGT_RESTORE_EXPECTED_DB='isolated_test'
for FIXTURE_RESULT in denied malformed unavailable; do
  export FIXTURE_RESULT
  : >"$work/log"
  if try_restore; then echo "Unsafe preflight $FIXTURE_RESULT accepted" >&2; exit 1; fi
  assert_no_mutation
done
export FIXTURE_RESULT=ok
: >"$work/log"
try_restore
grep -q '^preflight$' "$work/log"
grep -q 'pg_restore:.*--single-transaction.*--exit-on-error' "$work/log"
grep -Fq "current_database() = :'target_db'" "$work/query"
grep -Fq 'pg_catalog.pg_class' "$work/query"
grep -Fq 'pg_catalog.pg_proc' "$work/query"
grep -Fq 'pg_catalog.pg_namespace' "$work/query"
grep -Fq 'pg_catalog.pg_extension' "$work/query"
echo 'Five restore-gate shell fixtures passed; no database contacted.'
