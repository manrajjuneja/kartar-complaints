#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Deploy the Kartar Complaints app on the DigitalOcean droplet.
#
#   cd /var/www/kartar-complaints && ./deploy/deploy.sh
#
# Expects the repo checked out at APP_DIR with server/.env already filled in.
# ---------------------------------------------------------------------------
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/kartar-complaints}"
WEB_ROOT="${WEB_ROOT:-/var/www/kartar-complaints-web}"
PM2_APP="${PM2_APP:-kartar-complaints-api}"

log() { printf '\n\033[1;36m==> %s\033[0m\n' "$1"; }

cd "$APP_DIR"

log "Pulling latest code"
git pull --ff-only

log "Installing server dependencies"
npm --prefix server ci --omit=dev

log "Running database migrations"
npm --prefix server run migrate

log "Installing web dependencies"
npm --prefix web ci

log "Generating PWA icons"
npm --prefix web run icons

log "Building the web app"
# Node 18 keeps the Web Crypto API behind a flag; the service worker build
# (serialize-javascript, via @rollup/plugin-terser) needs the crypto global.
NODE_OPTIONS="--experimental-global-webcrypto ${NODE_OPTIONS:-}" npm --prefix web run build

log "Publishing static files"
mkdir -p "$WEB_ROOT"
rsync -a --delete web/dist/ "$WEB_ROOT"/

if [ ! -f "$WEB_ROOT/sw.js" ]; then
  echo "ERROR: sw.js missing from the build — the PWA will not install." >&2
  exit 1
fi

log "Reloading the API"
if pm2 describe "$PM2_APP" > /dev/null 2>&1; then
  pm2 reload "$PM2_APP" --update-env
else
  pm2 start deploy/ecosystem.config.js
fi
pm2 save

log "Reloading nginx"
sudo nginx -t && sudo systemctl reload nginx

log "Deploy complete"
pm2 status "$PM2_APP"
