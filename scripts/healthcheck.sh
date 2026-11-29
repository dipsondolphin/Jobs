#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
STATUS="$(curl -fsS http://127.0.0.1:4000/api/v1/status || true)"
if ! printf '%s' "$STATUS" | grep -q '"status":"operational"'; then
  echo "UNHEALTHY $(date -u +%FT%TZ) $STATUS" >> var/healthcheck.log
  exit 1
fi
echo "OK $(date -u +%FT%TZ)" >> var/healthcheck.log
