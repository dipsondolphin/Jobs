import { mkdirSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import pg from "pg";
import { envInt, optionalEnv } from "./env.ts";
import { createLogger } from "./logger.ts";

export interface Tx {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
}

export interface Database {
  readonly service: string;
  readonly driver: "pglite" | "postgres";
  readonly orm: any;
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
  exec(text: string): Promise<void>;
  transaction<R>(fn: (tx: Tx) => Promise<R>): Promise<R>;
  close(): Promise<void>;
  ping(): Promise<boolean>;
}

export interface DatabaseOptions {
  service: string;
  dataDir?: string;
  databaseUrl?: string;
}

const log = createLogger("kernel:db");

function rowsOf(result: unknown): any[] {
  if (Array.isArray(result)) return result;
  if (result && typeof result === "object" && Array.isArray((result as any).rows)) return (result as any).rows;
  return [];
}

/**
 * Every service owns its own PostgreSQL schema (production) or its own embedded
 * PostgreSQL data directory (local). No service ever reads another service's tables.
 */
export async function createDatabase(opts: DatabaseOptions): Promise<Database> {
  const url = opts.databaseUrl ?? optionalEnv("DATABASE_URL");

  if (url) {
    const pool = new pg.Pool({
      connectionString: url,
      max: envInt("DB_POOL_MAX", 10),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 8_000,
      statement_timeout: envInt("DB_STATEMENT_TIMEOUT_MS", 15_000),
      application_name: "dexxa-" + opts.service,
    });
    const orm = drizzlePg(pool);
    await pool.query("SELECT 1");
    log.info({ service: opts.service, driver: "postgres" }, "database connected");
    return {
      service: opts.service,
      driver: "postgres",
      orm,
      async query<T>(text: string, params: unknown[] = []) {
        const res = await pool.query(text, params as any[]);
        return res.rows as T[];
      },
      async exec(text: string) {
        await pool.query(text);
      },
      async transaction<R>(fn: (tx: Tx) => Promise<R>) {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const tx: Tx = {
            query: async <T>(text: string, params: unknown[] = []) =>
              (await client.query(text, params as any[])).rows as T[],
          };
          const result = await fn(tx);
          await client.query("COMMIT");
          return result;
        } catch (err) {
          await client.query("ROLLBACK").catch(() => undefined);
          throw err;
        } finally {
          client.release();
        }
      },
      async close() {
        await pool.end();
      },
      async ping() {
        try {
          await pool.query("SELECT 1");
          return true;
        } catch {
          return false;
        }
      },
    };
  }

  const dir = opts.dataDir ?? path.resolve("var", "data", opts.service);
  mkdirSync(dir, { recursive: true });
  const pglite = await PGlite.create({ dataDir: dir });
  const orm = drizzlePglite(pglite);
  return {
    service: opts.service,
    driver: "pglite",
    orm,
    async query<T>(text: string, params: unknown[] = []) {
      const res = await pglite.query(text, params as any[]);
      return rowsOf(res) as T[];
    },
    async exec(text: string) {
      await pglite.exec(text);
    },
    async transaction<R>(fn: (tx: Tx) => Promise<R>) {
      await pglite.exec("BEGIN");
      const tx: Tx = {
        query: async <T>(text: string, params: unknown[] = []) => rowsOf(await pglite.query(text, params as any[])) as T[],
      };
      try {
        const result = await fn(tx);
        await pglite.exec("COMMIT");
        return result;
      } catch (err) {
        await pglite.exec("ROLLBACK").catch(() => undefined);
        throw err;
      }
    },
    async close() {
      await pglite.close();
    },
    async ping() {
      try {
        await pglite.query("SELECT 1");
        return true;
      } catch {
        return false;
      }
    },
  };
}

/** Tenant-scoped transaction: sets app.tenant_id so RLS policies can enforce isolation. */
export async function withTenant<R>(db: Database, tenantId: string, fn: (tx: Tx) => Promise<R>): Promise<R> {
  return db.transaction(async (tx) => {
    await tx.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    return fn(tx);
  });
}

export function assertSchemaName(schema: string): string {
  if (!/^[a-z][a-z0-9_]*$/.test(schema)) throw new Error("Unsafe schema identifier: " + schema);
  return schema;
}
