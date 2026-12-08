#!/usr/bin/env bash
# Restore a backup made by scripts/backup.sh. OVERWRITES the current database,
# uploads and vectors.
#
#   bash scripts/restore.sh ~/backups/2026-12-10_0300
#   # from the off-site copy first:
#   rclone copy gdrive:finsight-backups/2026-12-10_0300 ~/restore && bash scripts/restore.sh ~/restore
set -euo pipefail
cd "$(dirname "$0")/.."

src=${1:?usage: restore.sh <backup-folder>}
src=$(cd "$src" && pwd)
for f in postgres.dump sessions.tar.gz qdrant.tar.gz; do
  [ -f "$src/$f" ] || { echo "missing $src/$f" >&2; exit 1; }
done

PROJECT=finsight-prod
COMPOSE=(docker compose -f docker-compose.prod.yml --env-file .env.prod)

read -r -p "This replaces ALL current data with $src. Type 'restore' to continue: " ok
[ "$ok" = "restore" ] || { echo "aborted"; exit 1; }

"${COMPOSE[@]}" up -d postgres qdrant redis
"${COMPOSE[@]}" stop backend web qdrant

echo "==> Postgres"
"${COMPOSE[@]}" exec -T postgres pg_restore -U finsight -d finsight --clean --if-exists \
  < "$src/postgres.dump"

restore_volume() {  # $1 = volume name without the project prefix
  docker run --rm -v "${PROJECT}_$1:/v" -v "$src:/in:ro" alpine \
    sh -c "find /v -mindepth 1 -delete && tar xzf /in/$1.tar.gz -C /v"
}
echo "==> Uploads";  restore_volume sessions
echo "==> Qdrant";   restore_volume qdrant

"${COMPOSE[@]}" up -d
echo "Restored from $src."
