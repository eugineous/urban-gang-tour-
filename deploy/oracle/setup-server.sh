#!/usr/bin/env bash
# One-time setup for the Urban Gang Tour site on an Ubuntu 24.04 server
# (Oracle Cloud Always Free, Ampere or AMD). Run as the default sudo user:
#   sudo bash setup-server.sh
# Safe to re-run: every step checks before it changes anything.
set -euo pipefail

NODE_VERSION="v24.22.3"
APP_USER="ugt"
APP_ROOT="/srv/ugt"
REPO_URL="https://github.com/eugineous/urban-gang-tour-.git"

[ "$(id -u)" = 0 ] || { echo "run with sudo"; exit 1; }
export DEBIAN_FRONTEND=noninteractive

echo "== packages"
apt-get update -q
apt-get install -y -q git curl ca-certificates debian-keyring debian-archive-keyring apt-transport-https gnupg cron xz-utils iptables-persistent

echo "== node $NODE_VERSION"
case "$(uname -m)" in aarch64|arm64) ARCH=arm64 ;; x86_64) ARCH=x64 ;; *) echo "unsupported arch"; exit 1 ;; esac
if [ "$(/opt/node/bin/node --version 2>/dev/null || true)" != "$NODE_VERSION" ]; then
  TMP=$(mktemp -d)
  FILE="node-$NODE_VERSION-linux-$ARCH.tar.xz"
  curl -fsSL -o "$TMP/$FILE" "https://nodejs.org/dist/$NODE_VERSION/$FILE"
  curl -fsSL -o "$TMP/SHASUMS256.txt" "https://nodejs.org/dist/$NODE_VERSION/SHASUMS256.txt"
  (cd "$TMP" && grep " $FILE\$" SHASUMS256.txt | sha256sum -c -)
  rm -rf /opt/node && mkdir -p /opt/node
  tar -xJf "$TMP/$FILE" -C /opt/node --strip-components=1
  rm -rf "$TMP"
fi
ln -sf /opt/node/bin/node /usr/local/bin/node
ln -sf /opt/node/bin/npm /usr/local/bin/npm
ln -sf /opt/node/bin/npx /usr/local/bin/npx

echo "== caddy (automatic HTTPS)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -q && apt-get install -y -q caddy
fi

echo "== firewall: Oracle Ubuntu images block 80/443 in iptables by default"
for port in 80 443; do
  iptables -C INPUT -p tcp -m state --state NEW --dport "$port" -j ACCEPT 2>/dev/null ||
    iptables -I INPUT 5 -p tcp -m state --state NEW --dport "$port" -j ACCEPT
done
netfilter-persistent save

echo "== swap (keeps builds safe on small shapes)"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "== app user and folders"
id "$APP_USER" >/dev/null 2>&1 || useradd --system --create-home --home-dir "$APP_ROOT/home" --shell /usr/sbin/nologin "$APP_USER"
mkdir -p "$APP_ROOT/releases" "$APP_ROOT/storage" /etc/ugt
chown -R "$APP_USER:$APP_USER" "$APP_ROOT"
chmod 750 "$APP_ROOT/storage"
touch /etc/ugt/ugt.env && chown root:"$APP_USER" /etc/ugt/ugt.env && chmod 640 /etc/ugt/ugt.env

echo "== source checkout"
if [ ! -d "$APP_ROOT/repo/.git" ]; then
  runuser -u "$APP_USER" -- git clone --filter=blob:none "$REPO_URL" "$APP_ROOT/repo"
fi

echo "== service, web server and scheduled jobs"
HERE="$(cd "$(dirname "$0")" && pwd)"
install -m 644 "$HERE/ugt-web.service" /etc/systemd/system/ugt-web.service
install -m 644 "$HERE/Caddyfile" /etc/caddy/Caddyfile
install -m 755 "$HERE/deploy.sh" /usr/local/bin/ugt-deploy
install -m 755 "$HERE/run-jobs.sh" /usr/local/bin/ugt-run-jobs
install -m 644 "$HERE/ugt-jobs.cron" /etc/cron.d/ugt-jobs
systemctl daemon-reload
systemctl enable ugt-web caddy cron
systemctl reload caddy || systemctl restart caddy

echo "Setup complete. Next: fill /etc/ugt/ugt.env (set-secrets.ps1), then run: sudo ugt-deploy"
