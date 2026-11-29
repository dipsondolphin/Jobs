#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p backups
docker compose exec -T postgres pg_dump -U dexxa -d dexxa_jobs -Fc > "backups/dexxa-$STAMP.dump"
find backups -name 'dexxa-*.dump' -mtime +7 -delete
ls -lh "backups/dexxa-$STAMP.dump"
