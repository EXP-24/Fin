#!/usr/bin/env bash
# Back up everything needed to rebuild the site: the Postgres database, the
# uploaded files and the Qdrant vectors. Keeps KEEP_DAYS days locally and,
# if RCLONE_REMOTE is set, copies each backup off the server.
#
#   bash scripts/backup.sh
#   # daily at 03:00 (crontab -e):
#   0 3 * * * cd /opt/finsight && bash scripts/backup.sh >> ~/backup.log 2>&1
#
# Qdrant is stopped for a few seconds while its files are copied, so the copy
# is consistent.
set -euo pipefail
cd "$(dirname "$0")/.."

env_get() { grep -E "^$1=" .env.prod 2>/dev/null | cut -d= -f2- | tr -d '"' | tr -d "'" || true; }

BACKUP_DIR=${BACKUP_DIR:-$HOME/backups}
KEEP_DAYS=${KEEP_DAYS:-7}
RCLONE_REMOTE=${RCLONE_REMOTE:-$(env_get RCLONE_REMOTE)}   # e.g. gdrive:finsight-backups
PROJECT=finsight-prod
COMPOSE=(docker compose -f docker-compose.prod.yml --env-file .env.prod)

stamp=$(date +%F_%H%M)
dest="$BACKUP_DIR/$stamp"
mkdir -p "$dest"
echo "[$(date)] backup -> $dest"

"${COMPOSE[@]}" exec -T postgres pg_dump -U finsight -Fc finsight > "$dest/postgres.dump"

tar_volume() {  # $1 = volume name without the project prefix
  docker run --rm -v "${PROJECT}_$1:/v:ro" -v "$dest:/out" alpine \
    tar czf "/out/$1.tar.gz" -C /v .
}
tar_volume sessions

"${COMPOSE[@]}" stop qdrant
trap '"${COMPOSE[@]}" start qdrant' EXIT
tar_volume qdrant
"${COMPOSE[@]}" start qdrant
trap - EXIT

ls -lh "$dest"

find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -mtime +"$KEEP_DAYS" -exec rm -rf {} +

if [ -n "$RCLONE_REMOTE" ]; then
  rclone copy "$dest" "$RCLONE_REMOTE/$stamp"
  rclone delete --min-age "$((KEEP_DAYS * 2))d" "$RCLONE_REMOTE"
  rclone rmdirs --leave-root "$RCLONE_REMOTE"
  echo "copied to $RCLONE_REMOTE/$stamp"
else
  echo "WARNING: RCLONE_REMOTE not set: this backup exists only on this server." >&2
fi
