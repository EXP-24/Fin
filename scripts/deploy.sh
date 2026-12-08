#!/usr/bin/env bash
# Pull the latest code and (re)start the production stack, then wait until the
# site answers on /api/health. Run on the server from the repo directory:
#
#   bash scripts/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -f .env.prod ]; then
  echo ".env.prod is missing: cp .env.prod.example .env.prod and fill it in." >&2
  exit 1
fi
DOMAIN=$(grep -E '^FINSIGHT_DOMAIN=' .env.prod | cut -d= -f2- | tr -d '"' | tr -d "'")
COMPOSE=(docker compose -f docker-compose.prod.yml --env-file .env.prod)

echo "==> git pull"
git pull --ff-only

echo "==> Building and starting containers"
"${COMPOSE[@]}" up -d --build --remove-orphans

echo "==> Removing old images"
docker image prune -f >/dev/null

echo "==> Waiting for https://$DOMAIN/api/health (the model loads on start)"
for _ in $(seq 1 60); do
  if curl -fsS "https://$DOMAIN/api/health" >/dev/null 2>&1; then
    echo "OK: https://$DOMAIN is up"
    "${COMPOSE[@]}" ps
    exit 0
  fi
  sleep 5
done

echo "Not healthy after 5 minutes. Recent backend logs:" >&2
"${COMPOSE[@]}" logs --tail 50 backend >&2
exit 1
