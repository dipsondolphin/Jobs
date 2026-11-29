import type { Database, Tx } from "./db.ts";
import { assertSchemaName } from "./db.ts";
import { newId } from "./ids.ts";
import { hmacSha256 } from "./crypto.ts";
import { createLogger } from "./logger.ts";

const log = createLogger("kernel:outbox");

export interface DomainEventInput {
  type: string;
  aggregateType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
  tenantId?: string | null;
  version?: number;
  traceId?: string | null;
}

/** Writes the event in the SAME transaction as the state change (transactional outbox). */
export async function emitEvent(tx: Tx, schema: string, producer: string, event: DomainEventInput): Promise<string> {
  const safe = assertSchemaName(schema);
  const id = newId("evt");
  await tx.query(
    'INSERT INTO "' + safe + '".outbox_events ' +
      "(id, type, version, producer, tenant_id, aggregate_type, aggregate_id, trace_id, payload) " +
      "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)",
    [
      id, event.type, event.version ?? 1, producer, event.tenantId ?? null,
      event.aggregateType, event.aggregateId, event.traceId ?? null, JSON.stringify(event.payload),
    ],
  );
  return id;
}

export interface PublisherOptions {
  db: Database;
  schema: string;
  service: string;
  busUrl: string;
  secret: string;
  intervalMs?: number;
  batchSize?: number;
}

/**
 * At-least-once relay. Runs inside the owning service, so a bus outage degrades
 * integration only — never the request path. Failures back off exponentially.
 */
export function startOutboxPublisher(opts: PublisherOptions): { stop: () => void } {
  const schema = assertSchemaName(opts.schema);
  const { db, service, busUrl, secret } = opts;
  const interval = opts.intervalMs ?? 1500;
  const batchSize = opts.batchSize ?? 25;
  let running = false;
  let stopped = false;

  async function claim(): Promise<any[]> {
    return db.query<any>(
      "WITH batch AS (" +
        ' SELECT id FROM "' + schema + '".outbox_events' +
        " WHERE published_at IS NULL AND available_at <= now()" +
        " ORDER BY occurred_at ASC LIMIT $1 FOR UPDATE SKIP LOCKED" +
        ")" +
        ' UPDATE "' + schema + '".outbox_events o SET attempts = o.attempts + 1' +
        " FROM batch WHERE o.id = batch.id" +
        " RETURNING o.id, o.type, o.version, o.producer, o.occurred_at, o.tenant_id," +
        " o.aggregate_type, o.aggregate_id, o.trace_id, o.payload, o.attempts",
      [batchSize],
    );
  }

  async function tick() {
    if (running || stopped) return;
    running = true;
    try {
      const rows = await claim();
      if (rows.length === 0) return;
      const events = rows.map((r) => ({
        id: r.id, type: r.type, version: r.version, producer: r.producer,
        occurredAt: new Date(r.occurred_at).toISOString(), tenantId: r.tenant_id,
        aggregateType: r.aggregate_type, aggregateId: r.aggregate_id, traceId: r.trace_id, payload: r.payload,
      }));
      const body = JSON.stringify({ events });
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(busUrl + "/v1/events", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-dexxa-signature": hmacSha256(secret, body),
            "x-dexxa-producer": service,
          },
          body,
          signal: controller.signal,
        });
        if (!res.ok) throw new Error("bus responded " + res.status);
        await Promise.all(rows.map((r) =>
          db.query('UPDATE "' + schema + '".outbox_events SET published_at = now(), last_error = NULL WHERE id = $1', [r.id])));
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        log.warn({ service, err: message, count: rows.length }, "outbox publish failed, will retry");
        await Promise.all(rows.map((r) => {
          const delay = Math.min(300, Math.pow(2, Math.min(r.attempts, 8)));
          return db.query(
            'UPDATE "' + schema + '".outbox_events SET available_at = now() + ($2 || \' seconds\')::interval, last_error = $3 WHERE id = $1',
            [r.id, String(delay), message.slice(0, 500)],
          );
        }));
      } finally {
        clearTimeout(timeout);
      }
    } catch (err) {
      log.error({ service, err }, "outbox tick failed");
    } finally {
      running = false;
    }
  }

  const timer = setInterval(() => void tick(), interval);
  timer.unref?.();
  void tick();
  return { stop() { stopped = true; clearInterval(timer); } };
}
