#!/usr/bin/env bash
# Point the DuckDNS name at this server's current public IP. A Reserved Public
# IP already keeps the address fixed; this is a safety net. Reads
# DUCKDNS_SUBDOMAIN and DUCKDNS_TOKEN from .env.prod.
#
#   # every 5 minutes (crontab -e):
#   */5 * * * * cd /opt/finsight && bash scripts/duckdns-update.sh >/dev/null 2>&1
set -euo pipefail
cd "$(dirname "$0")/.."

env_get() { grep -E "^$1=" .env.prod | cut -d= -f2- | tr -d '"' | tr -d "'"; }
sub=$(env_get DUCKDNS_SUBDOMAIN)
token=$(env_get DUCKDNS_TOKEN)

# The token goes through a curl config on stdin so it never appears in `ps`.
result=$(printf 'url = "https://www.duckdns.org/update?domains=%s&token=%s&ip="\n' "$sub" "$token" \
  | curl -fsS --max-time 20 -K -)
echo "$(date) duckdns: $result"
[ "$result" = "OK" ]
