# Database and storage operations

## Connection pooling
Use `docker compose -f docker-compose.yml -f docker-compose.db.yml up -d` to add PgBouncer on `127.0.0.1:6432`.
Point services at it by setting `DATABASE_URL=postgres://dexxa:<password>@pgbouncer:6432/dexxa_jobs` (transaction pooling).
Keep direct Postgres access for migrations (session-level features).

## Point-in-time recovery (PITR)
The DB overlay enables `archive_mode` and writes WAL to the `wal_archive` volume.
- Base backup: `pg_basebackup -h postgres -U dexxa -D /backup/base -Ft -z -P`
- Restore: stop Postgres, replace data with base backup + WAL files, set `restore_command='cp /var/lib/postgresql/wal_archive/%f %p'`, start and recover to a timestamp.

## Row-level security
Not enabled yet. Tenant isolation currently relies on application-level `withTenant` plus schema-per-service. Enabling RLS requires every request to set `app.tenant_id`; plan before rolling out.

## Partitioning
High-volume tables (`audit_log`, `outbox_events`, `consumed_events`) should move to monthly range partitions. Until then, retention deletes old rows:
`psql "$DATABASE_URL" -c "SELECT set_config('dexxa.schema','ats',false)" -f scripts/db-retention.sql`

## Encryption at rest
Enable LUKS on the host data volume (or provider-managed encrypted disks). Backups must be encrypted (age/gpg) before offsite storage.

## Object storage
Media is stored on disk with immutable WebP variants. For S3-compatible storage, mount a bucket or add a signed S3 adapter; signed local URLs are HMAC-based today.
