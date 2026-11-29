# Deployment guide

## 1. Target topology (initial)

| Component | Spec |
| --- | --- |
| Host | Ubuntu 24.04 LTS, 4 vCPU, 4 GB RAM, 200 GB SSD |
| Runtime | Docker Engine 27+ with Compose, or Coolify |
| Database | PostgreSQL 17 (managed or container), PgBouncer optional |
| Edge | Cloudflare proxy + WAF, origin locked to Cloudflare IP ranges |
| TLS | Caddy automatic certificates or Cloudflare edge |

## 2. First installation

```bash
git clone <repository> dexxa-jobs-os && cd dexxa-jobs-os
cp .env.example .env
openssl rand -base64 48   # EVENT_SIGNING_SECRET
openssl rand -base64 32   # ENCRYPTION_KEY
# Generate the signing keypair once and store it in a secret manager:
node -e "const c=require('crypto');const p=c.generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});console.log(Buffer.from(p.privateKey).toString('base64'));console.log(Buffer.from(p.publicKey).toString('base64'))"
```

Put the two base64 outputs into `JWT_PRIVATE_KEY` and `JWT_PUBLIC_KEY`. Set `DATABASE_URL` and
`NODE_ENV=production`.

```bash
docker compose --profile prod up -d --build
docker compose ps
curl -fsS http://127.0.0.1:4000/api/v1/status
```

Installation is idempotent: migrations are checksum-verified and skip already-applied files; subscriber
seeding uses upserts; no step overwrites existing secrets or data.

## 3. Interrupted installation recovery

1. `docker compose ps` — identify unhealthy containers.
2. `docker compose logs <service> | tail -100` — look for migration or connection errors.
3. Re-run `docker compose up -d` — completed migrations are skipped, partially executed DDL is rolled back
   by PostgreSQL per statement; no manual cleanup is normally required.
4. If a migration was edited after application, startup fails by design: revert the file or add a new
   migration. Never delete the `_migrations` row to force it through.

## 4. Upgrade

```bash
git pull
docker compose build
docker compose up -d --no-deps identity   # migrate one service first
curl -fsS http://127.0.0.1:4001/readyz
docker compose up -d
```

Roll back by checking out the previous tag and rebuilding; forward-only migrations mean the database may
be ahead of the code, so roll back only when the release contains no destructive migration.

## 5. Backup and restore

```bash
# Logical backup per schema
for s in identity employers jobs search candidates ats universities career notifications billing bus; do
  pg_dump --schema=$s --format=custom "$DATABASE_URL" > "backup-$s-$(date +%F).dump"
done
# Restore
pg_restore --clean --if-exists --schema=identity -d "$DATABASE_URL" backup-identity-2026-01-01.dump
```

Object storage (CVs, certificates) must be backed up separately and encrypted. A restore drill is required
before the platform is declared production-ready (Sprint 41).

## 6. Health and alerting

- `/healthz` — process liveness.
- `/readyz` — dependency readiness (database).
- `/metrics` — request counts, 5xx total, p95 latency.
- `/api/v1/status` — aggregated platform view used by the public status page.
- Alert on: any `readyz` failing 2 minutes, 5xx rate > 1% for 5 minutes, disk > 80%, dead letters > 0 for
  15 minutes, certificate expiry < 14 days.

## 7. Cloudflare

1. Proxy `jobs.dexxabyte.com` through Cloudflare with Full (strict) TLS.
2. WAF managed rules + rate limiting rule on `/api/v1/auth/*` (10 req/min per IP).
3. Origin firewall allows only Cloudflare IP ranges on 80/443.
4. Cache public HTML at the edge for 60 s, static assets immutable for 1 year.
5. Never cache `/api/v1/*` responses that contain personal data.

## 8. Rollback and incident runbook

1. Declare incident; capture request ids and the status page state.
2. Isolate the failing service: `docker compose stop <service>`. Other services keep serving; the gateway
   returns 503 only for that path.
3. Inspect `bus.deliveries` for stuck events and `*.outbox_events` for unpublished rows.
4. Replay dead letters with `POST /v1/dead-letters/:id/replay` (internal credential).
5. Roll back the image tag if the fault is in code; otherwise fix forward.
6. Write the post-incident record into `docs/DECISION_LOG.md` if it changes architecture.

## 8b. Verified deployment record — 2026-11-29

Target: Ubuntu 24.04.5 LTS, 4 vCPU, 3.8 GB RAM, 24 GB SSD (host `jobs` at 192.168.100.81).
Method: SSH key access, git pull, `docker compose build`, `docker compose up -d`.

| Check | Result |
| --- | --- |
| Docker / Compose | 29.10.1 / v5.8.1, present on host |
| Backend images | 14 built |
| Web image | built after adding `public/` assets |
| Containers | postgres + 12 services + gateway + web running |
| Gateway health | `operational`, all services up |
| End-to-end smoke (remote) | **29/29 pass** |
| Web routes (remote) | 11/11 return 200 |
| Referral attribution (remote) | signup credited, 10 points |
| Salary benchmark (remote) | n=5, median computed, suppression logic active |
| Memory in use | ~1.9 GB of 3.8 GB (~50%) |
| Disk after builds | 11 GB of 24 GB used |

Findings fixed during the deployment:
1. Compose lacked referrals/salaries services and gateway URLs — added.
2. Web image failed because `apps/web/public` was absent — added favicon assets.
3. Bus subscriber URLs were hardcoded to `127.0.0.1`, breaking Docker DNS — now resolved from environment.
4. Auth rate limits blocked legitimate high-volume testing from one IP — limits are now configurable (`LOGIN_RATE_LIMIT_MAX`, `REGISTER_RATE_LIMIT_MAX`).

Not yet done on this host: TLS/Cloudflare, PgBouncer, off-host backups, monitoring stack, load test.
The host disk (24 GB) is below the 200 GB reference specification; image builds consume ~4 GB.

## 9. Environment matrix

| Variable | Required in production | Notes |
| --- | --- | --- |
| DATABASE_URL | yes | PostgreSQL 17 |
| JWT_PRIVATE_KEY / JWT_PUBLIC_KEY | yes | base64 PKCS8/SPKI |
| EVENT_SIGNING_SECRET | yes | ≥32 random bytes |
| ENCRYPTION_KEY | yes | TOTP seed encryption |
| JWT_ISSUER | yes | e.g. https://jobs.dexxabyte.com |
| SERVICE URLs | defaults are localhost | set per environment |
| NODE_ENV=production | yes | disables dev tokens and verbose errors |

Production startup must fail closed when required secrets are missing; the current implementation uses
documented defaults in development only — enforcing a hard failure is tracked in KNOWN_ISSUES.
