import { createLogger, hmacSha256, newId } from "@dexxa/kernel";
import type { Database } from "@dexxa/kernel";

const log = createLogger("bus:delivery");

export interface DeliveryWorkerOptions {
  db: Database;
  secret: string;
  intervalMs?: number;
  batchSize?: number;
  maxAttempts?: number;
}

/**
 * At-least-once delivery with exponential backoff and a dead-letter state.
 * Consumers must be idempotent (each service keeps a consumed_events ledger).
 */
export function startDeliveryWorker(opts: DeliveryWorkerOptions) {
  const { db, secret } = opts;
  const interval = opts.intervalMs ?? 1000;
  const batch = opts.batchSize ?? 20;
  const maxAttempts = opts.maxAttempts ?? 12;
  let running = false;
  let stopped = false;

  async function tick() {
    if (running || stopped) return;
    running = true;
    try {
      const due = await db.query<any>(
        `WITH claimed AS (
           SELECT d.id FROM bus.deliveries d
           WHERE d.status = 'pending' AND d.next_attempt_at <= now()
           ORDER BY d.next_attempt_at ASC
           LIMIT $1
           FOR UPDATE SKIP LOCKED
         )
         UPDATE bus.deliveries d
         SET attempts = d.attempts + 1, next_attempt_at = now() + interval '30 seconds'
         FROM claimed, bus.events e, bus.subscribers s
         WHERE d.id = claimed.id AND e.id = d.event_id AND s.name = d.subscriber
         RETURNING d.id, d.attempts, s.url, s.name AS subscriber,
                   e.id AS event_id, e.type, e.version, e.producer, e.occurred_at,
                   e.tenant_id, e.aggregate_type, e.aggregate_id, e.trace_id, e.payload`,
        [batch],
      );
      if (due.length === 0) return;

      await Promise.all(due.map(async (d) => {
        const body = JSON.stringify({
          id: d.event_id,
          type: d.type,
          version: d.version,
          producer: d.producer,
          occurredAt: new Date(d.occurred_at).toISOString(),
          tenantId: d.tenant_id,
          aggregateType: d.aggregate_type,
          aggregateId: d.aggregate_id,
          traceId: d.trace_id,
          payload: d.payload,
        });
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
          const res = await fetch(`${d.url}/v1/events/inbox`, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-dexxa-signature": hmacSha256(secret, body),
              "x-dexxa-event-id": d.event_id,
            },
            body,
            signal: controller.signal,
          });
          if (!res.ok) throw new Error(`subscriber ${d.subscriber} responded ${res.status}`);
          await db.query(
            `UPDATE bus.deliveries SET status = 'delivered', delivered_at = now(), last_error = NULL WHERE id = $1`,
            [d.id],
          );
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          const dead = d.attempts >= maxAttempts;
          const delay = Math.min(600, Math.pow(2, Math.min(d.attempts, 9)));
          await db.query(
            `UPDATE bus.deliveries
             SET status = $2, last_error = $3,
                 next_attempt_at = now() + ($4 || ' seconds')::interval
             WHERE id = $1`,
            [d.id, dead ? "dead_letter" : "pending", message.slice(0, 500), String(delay)],
          );
          if (dead) log.error({ subscriber: d.subscriber, eventId: d.event_id, err: message }, "delivery dead-lettered");
        } finally {
          clearTimeout(timer);
        }
      }));
    } catch (err) {
      log.error({ err }, "delivery loop failed");
    } finally {
      running = false;
    }
  }

  const timer = setInterval(() => void tick(), interval);
  timer.unref?.();
  void tick();
  return { stop: () => { stopped = true; clearInterval(timer); }, tick };
}

export async function enqueueDeliveries(
  db: Database,
  event: { id: string; type: string },
  subscribers: Array<{ name: string }>,
): Promise<number> {
  let created = 0;
  for (const sub of subscribers) {
    const rows = await db.query<{ id: string }>(
      `INSERT INTO bus.deliveries (id, event_id, subscriber)
       VALUES ($1,$2,$3) ON CONFLICT (event_id, subscriber) DO NOTHING RETURNING id`,
      [newId("dlv"), event.id, sub.name],
    );
    created += rows.length;
  }
  return created;
}
