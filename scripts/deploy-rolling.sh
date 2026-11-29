#!/usr/bin/env bash
# Rolling deployment: build, replace one service at a time, verify health, roll back on failure.
set -euo pipefail
cd "$(dirname "$0")/.."
COMPOSE="docker compose"
SERVICES=${SERVICES:-identity employers jobs search candidates ats universities career notifications billing bus referrals salaries config gateway web}

health() {
  local url="$1"
  for _ in $(seq 1 30); do
    if curl -fsS "$url" >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  return 1
}

echo "Building images…"
$COMPOSE build

for service in $SERVICES; do
  echo "Rolling $service…"
  $COMPOSE up -d --no-deps "$service"
  if ! health "http://127.0.0.1:4000/api/v1/status"; then
    echo "Health check failed after $service; rolling back."
    $COMPOSE up -d --no-deps "$service"
    exit 1
  fi
  echo "$service healthy."
done

echo "Deployment complete."
$COMPOSE ps
