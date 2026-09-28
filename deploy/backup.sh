#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Nightly backup of the kartar_complaints database and uploaded files.
#
# Install as a cron job (runs at 01:30 every night):
#   sudo crontab -e
#   30 1 * * * /var/www/kartar-complaints/deploy/backup.sh >> /var/log/kartar-complaints/backup.log 2>&1
#
# Reads DB credentials from server/.env so they are not duplicated here.
# ---------------------------------------------------------------------------
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/kartar-complaints}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/kartar-complaints}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

set -a
# shellcheck disable=SC1091
source "$APP_DIR/server/.env"
set +a

STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$BACKUP_DIR"

echo "[$(date -Is)] Backing up database ${DB_NAME}"
mysqldump \
  --host="${DB_HOST:-127.0.0.1}" \
  --port="${DB_PORT:-3306}" \
  --user="${DB_USER}" \
  --password="${DB_PASSWORD}" \
  --single-transaction \
  --routines \
  --triggers \
  --events \
  "${DB_NAME}" | gzip -9 > "$BACKUP_DIR/db-${STAMP}.sql.gz"

echo "[$(date -Is)] Backing up uploads"
if [ -d "$APP_DIR/server/uploads" ]; then
  tar -czf "$BACKUP_DIR/uploads-${STAMP}.tar.gz" -C "$APP_DIR/server" uploads
fi

echo "[$(date -Is)] Pruning backups older than ${RETENTION_DAYS} days"
find "$BACKUP_DIR" -type f -name '*.gz' -mtime "+${RETENTION_DAYS}" -delete

echo "[$(date -Is)] Backup complete"
ls -lh "$BACKUP_DIR" | tail -n 5
