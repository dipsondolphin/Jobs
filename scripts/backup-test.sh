#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
./scripts/backup.sh | tail -1
LATEST="$(ls -t backups/*.dump | head -1)"
echo "BACKUP=$LATEST"
docker compose exec -T postgres dropdb -U dexxa --if-exists dexxa_restore_test
docker compose exec -T postgres createdb -U dexxa dexxa_restore_test
docker compose exec -T postgres pg_restore -U dexxa -d dexxa_restore_test < "$LATEST" || true
TABLES="$(docker compose exec -T postgres psql -U dexxa -d dexxa_restore_test -tAc "select count(*) from information_schema.tables where table_schema not in ('pg_catalog','information_schema')")"
echo "RESTORED_TABLES=$TABLES"
docker compose exec -T postgres dropdb -U dexxa dexxa_restore_test
