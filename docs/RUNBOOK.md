# Operations runbook

## Health
- `GET /api/v1/status` returns the platform status and per-service latency.
- `scripts/healthcheck.sh` runs every 5 minutes via cron, appends to `var/healthcheck.log`, fails when the platform is not operational or disk usage reaches 90%, and posts to `ALERT_WEBHOOK_URL` when set.

## Backup and restore
1. `scripts/backup.sh` → `backups/dexxa-<stamp>.dump` (7-day retention).
2. `scripts/backup-test.sh` restores the newest dump into `dexxa_restore_test`, counts tables, and drops it. Last verified: 272 KB dump → 143 tables.
3. For disaster recovery, stop the stack, replace the Postgres volume with a restored dump, then start.

## Rollback
1. `git log --oneline` and `git checkout <previous-sha>`.
2. `docker compose build <service> && docker compose up -d <service>`.
3. Verify `/api/v1/status` and `scripts/smoke.mjs`.

## Incident checklist
1. Check `docker compose ps` and `docker compose logs --tail 100 <service>`.
2. Confirm the gateway status page; independent services keep serving when one fails.
3. If auth fails after a key rotation, confirm JWKS contains the signing kid before restarting services.
4. Escalate with the request id from the problem+json response.
