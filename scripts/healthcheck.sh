#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p var
STAMP="$(date -u +%FT%TZ)"
STATUS="$(curl -fsS --max-time 5 http://127.0.0.1:4000/api/v1/status || true)"
DISK="$(df -P / | awk 'NR==2 {gsub("%","",$5); print $5}')"
HEALTHY=1
if ! printf '%s' "$STATUS" | grep -q '"status":"operational"'; then HEALTHY=0; fi
if [ "${DISK:-0}" -ge 90 ]; then HEALTHY=0; fi
if [ "$HEALTHY" -eq 1 ]; then
  echo "OK $STAMP disk=${DISK}%" >> var/healthcheck.log
  exit 0
fi
echo "ALERT $STAMP disk=${DISK}% status=${STATUS:0:200}" >> var/healthcheck.log
if [ -n "${ALERT_WEBHOOK_URL:-}" ]; then
  curl -fsS -X POST -H 'content-type: application/json' \
    --data "{\"text\":\"Dexxa Jobs OS health alert: disk=${DISK}% at $STAMP\"}" \
    "$ALERT_WEBHOOK_URL" >/dev/null 2>&1 || true
fi
exit 1
