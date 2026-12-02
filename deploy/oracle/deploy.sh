#!/usr/bin/env bash
# Build and release a commit of the site, then switch traffic to it.
#   sudo ugt-deploy                 # latest origin/main
#   sudo ugt-deploy <commit|branch> # a specific ref
# Each release is built in its own folder. Traffic only moves once the build
# succeeds, and it moves back automatically if the new release fails its health check.
set -euo pipefail

APP_USER="ugt"
APP_ROOT="/srv/ugt"
REPO="$APP_ROOT/repo"
REF="${1:-origin/main}"
KEEP=4

[ "$(id -u)" = 0 ] || { echo "run with sudo"; exit 1; }
as_app() { runuser -u "$APP_USER" -- "$@"; }

as_app git -C "$REPO" fetch --prune --quiet origin
SHA="$(as_app git -C "$REPO" rev-parse --verify "$REF^{commit}")"
DIR="$APP_ROOT/releases/$SHA"
echo "== release ${SHA:0:12}"

if [ ! -f "$DIR/.next/BUILD_ID" ]; then
  rm -rf "$DIR" && mkdir -p "$DIR" && chown "$APP_USER:$APP_USER" "$DIR"
  as_app bash -c "git -C '$REPO' archive '$SHA' | tar -x -C '$DIR'"
  # Build with the same environment the server runs with (NEXT_PUBLIC_* values are compiled in).
  as_app bash -c "set -a; . /etc/ugt/ugt.env; set +a; export NODE_ENV=production UGT_STORAGE_DIR='$APP_ROOT/storage';
    cd '$DIR' && npm ci --no-audit --no-fund --loglevel=error && npm run build"
fi

PREVIOUS="$(readlink -f "$APP_ROOT/current" 2>/dev/null || true)"
ln -sfn "$DIR" "$APP_ROOT/current.next" && mv -Tf "$APP_ROOT/current.next" "$APP_ROOT/current"
systemctl restart ugt-web

healthy=0
for _ in $(seq 1 45); do
  if curl -fsS --max-time 5 http://127.0.0.1:3000/api/health >/dev/null 2>&1 &&
     curl -fsS --max-time 15 -o /dev/null http://127.0.0.1:3000/; then healthy=1; break; fi
  sleep 2
done

if [ "$healthy" != 1 ]; then
  echo "!! release ${SHA:0:12} failed its health check"
  if [ -n "$PREVIOUS" ] && [ -d "$PREVIOUS" ] && [ "$PREVIOUS" != "$DIR" ]; then
    ln -sfn "$PREVIOUS" "$APP_ROOT/current.next" && mv -Tf "$APP_ROOT/current.next" "$APP_ROOT/current"
    systemctl restart ugt-web
    echo "!! rolled back to $(basename "$PREVIOUS" | cut -c1-12)"
  fi
  journalctl -u ugt-web -n 40 --no-pager || true
  exit 1
fi

echo "$SHA $(date -u +%FT%TZ)" >> "$APP_ROOT/releases.log"
# Keep the newest releases (and whatever is live).
ls -1dt "$APP_ROOT"/releases/*/ 2>/dev/null | tail -n +$((KEEP + 1)) | while read -r old; do
  [ "$(readlink -f "$old")" = "$(readlink -f "$APP_ROOT/current")" ] || rm -rf "$old"
done
echo "== live: ${SHA:0:12}"
