import { readdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { sha256 } from "./crypto.ts";
import { createLogger } from "./logger.ts";
import type { Database } from "./db.ts";

const log = createLogger("kernel:migrations");

export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

/**
 * Forward-only, checksum-verified migrations. A previously applied file may never
 * change — editing history is rejected instead of silently corrupting environments.
 */
export async function runMigrations(db: Database, dir: string, schema: string): Promise<MigrationResult> {
  if (!/^[a-z][a-z0-9_]*$/.test(schema)) throw new Error(`Unsafe schema name: ${schema}`);
  await db.exec(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
  await db.exec(`
    CREATE TABLE IF NOT EXISTS "${schema}"._migrations (
      name text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);

  if (!existsSync(dir)) {
    log.warn({ dir }, "migrations directory missing — nothing to apply");
    return { applied: [], skipped: [] };
  }

  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const existing = await db.query<{ name: string; checksum: string }>(
    `SELECT name, checksum FROM "${schema}"._migrations`,
  );
  const applied = new Map(existing.map((r) => [r.name, r.checksum]));
  const result: MigrationResult = { applied: [], skipped: [] };

  for (const file of files) {
    const sqlText = readFileSync(path.join(dir, file), "utf8");
    const checksum = sha256(sqlText);
    const previous = applied.get(file);
    if (previous) {
      if (previous !== checksum) {
        throw new Error(`Migration ${schema}/${file} was modified after being applied. Add a new migration instead.`);
      }
      result.skipped.push(file);
      continue;
    }
    log.info({ schema, file }, "applying migration");
    await db.exec(sqlText);
    await db.query(`INSERT INTO "${schema}"._migrations (name, checksum) VALUES ($1, $2)`, [file, checksum]);
    result.applied.push(file);
  }
  return result;
}

/** Reusable SQL every service owns: transactional outbox + idempotency ledger. */
export function sharedTablesSQL(schema: string): string {
  return `
CREATE SCHEMA IF NOT EXISTS "${schema}";
CREATE TABLE IF NOT EXISTS "${schema}".outbox_events (
  id text PRIMARY KEY,
  type text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  producer text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  tenant_id text,
  aggregate_type text NOT NULL,
  aggregate_id text NOT NULL,
  trace_id text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  published_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  last_error text
);
CREATE INDEX IF NOT EXISTS outbox_events_pending_idx
  ON "${schema}".outbox_events (available_at) WHERE published_at IS NULL;

CREATE TABLE IF NOT EXISTS "${schema}".idempotency_keys (
  key text PRIMARY KEY,
  scope text NOT NULL,
  request_hash text NOT NULL,
  status_code integer,
  response jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours'
);
CREATE INDEX IF NOT EXISTS idempotency_expiry_idx ON "${schema}".idempotency_keys (expires_at);

CREATE TABLE IF NOT EXISTS "${schema}".audit_log (
  id text PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_id text,
  actor_type text NOT NULL DEFAULT 'user',
  tenant_id text,
  action text NOT NULL,
  resource_type text NOT NULL,
  resource_id text,
  outcome text NOT NULL DEFAULT 'success',
  ip text,
  user_agent text,
  request_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS audit_log_tenant_time_idx ON "${schema}".audit_log (tenant_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS audit_log_resource_idx ON "${schema}".audit_log (resource_type, resource_id);

CREATE TABLE IF NOT EXISTS "${schema}".consumed_events (
  event_id text PRIMARY KEY,
  type text NOT NULL,
  consumed_at timestamptz NOT NULL DEFAULT now()
);
`;
}
