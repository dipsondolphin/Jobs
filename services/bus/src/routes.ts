import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { EventEnvelope } from "@dexxa/contracts";
import { badRequest, forbidden, hmacSha256, parse, safeEqual, clientIp, audit } from "@dexxa/kernel";
import type { Database } from "@dexxa/kernel";
import { enqueueDeliveries } from "./delivery.ts";
import { loadSubscribers, subscribersFor } from "./subscribers.ts";

const BatchInput = z.object({ events: z.array(EventEnvelope).min(1).max(100) });
const SubscriberInput = z.object({
  name: z.string().min(2).max(60),
  url: z.string().url(),
  events: z.array(z.string().min(1).max(80)).min(1),
});

export async function registerBusRoutes(
  app: FastifyInstance,
  deps: { db: Database; secret: string; internalSecret: string },
): Promise<void> {
  const { db, secret } = deps;

  function requireInternal(req: any) {
    const provided = req.headers["x-internal-secret"];
    if (typeof provided !== "string" || !safeEqual(provided, deps.internalSecret)) {
      throw forbidden("Internal credential required");
    }
  }

  app.post("/v1/events", {
    schema: { tags: ["events"], summary: "Accept a batch of published domain events", security: [] },
    handler: async (req, reply) => {
      const raw = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
      const signature = req.headers["x-dexxa-signature"];
      if (typeof signature !== "string" || !safeEqual(hmacSha256(secret, raw), signature)) {
        throw badRequest("Invalid event signature");
      }
      const body = parse(BatchInput, typeof req.body === "string" ? JSON.parse(req.body) : req.body);
      const subscribers = loadSubscribers();
      let accepted = 0;
      let duplicates = 0;
      let queued = 0;

      for (const evt of body.events) {
        const inserted = await db.query<{ id: string }>(
          `INSERT INTO bus.events
            (id, type, version, producer, occurred_at, tenant_id, aggregate_type, aggregate_id, trace_id, payload)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)
           ON CONFLICT (id) DO NOTHING RETURNING id`,
          [evt.id, evt.type, evt.version, evt.producer, evt.occurredAt, evt.tenantId ?? null,
           evt.aggregateType, evt.aggregateId, evt.traceId ?? null, JSON.stringify(evt.payload)],
        );
        if (inserted.length === 0) {
          duplicates += 1;
          continue;
        }
        accepted += 1;
        queued += await enqueueDeliveries(db, evt, subscribersFor(subscribers, evt.type));
      }

      reply.code(202);
      return { accepted, duplicates, deliveriesQueued: queued };
    },
  });

  app.get("/v1/events", {
    schema: { tags: ["events"], summary: "Inspect recent events (internal)" },
    handler: async (req) => {
      requireInternal(req);
      const { type, limit } = req.query as { type?: string; limit?: string };
      const rows = await db.query(
        `SELECT id, type, producer, occurred_at, tenant_id, aggregate_type, aggregate_id
         FROM bus.events WHERE ($1::text IS NULL OR type = $1)
         ORDER BY received_at DESC LIMIT $2`,
        [type ?? null, Math.min(Number(limit) || 50, 200)],
      );
      return { events: rows };
    },
  });

  app.get("/v1/events/:id", {
    schema: { tags: ["events"], summary: "Read one event and its deliveries" },
    handler: async (req) => {
      requireInternal(req);
      const { id } = req.params as { id: string };
      const events = await db.query("SELECT * FROM bus.events WHERE id = $1", [id]);
      if (!events[0]) throw badRequest("Event not found");
      const deliveries = await db.query(
        "SELECT id, subscriber, status, attempts, delivered_at, last_error FROM bus.deliveries WHERE event_id = $1",
        [id],
      );
      return { event: events[0], deliveries };
    },
  });

  app.get("/v1/dead-letters", {
    schema: { tags: ["events"], summary: "List dead-lettered deliveries" },
    handler: async (req) => {
      requireInternal(req);
      const rows = await db.query(
        `SELECT d.id, d.event_id, d.subscriber, d.attempts, d.last_error, e.type
         FROM bus.deliveries d JOIN bus.events e ON e.id = d.event_id
         WHERE d.status = 'dead_letter' ORDER BY d.created_at DESC LIMIT 100`,
      );
      return { deadLetters: rows };
    },
  });

  app.post("/v1/dead-letters/:id/replay", {
    schema: { tags: ["events"], summary: "Replay a dead-lettered delivery" },
    handler: async (req) => {
      requireInternal(req);
      const { id } = req.params as { id: string };
      await db.query(
        `UPDATE bus.deliveries SET status = 'pending', attempts = 0, next_attempt_at = now(), last_error = NULL WHERE id = $1`,
        [id],
      );
      return { replayed: true };
    },
  });

  app.get("/v1/subscriptions", {
    schema: { tags: ["events"], summary: "Effective subscriber routing table" },
    handler: async () => ({ subscribers: loadSubscribers() }),
  });

  app.post("/v1/subscriptions", {
    schema: { tags: ["events"], summary: "Persist a subscriber for auditing (config-driven routing)" },
    handler: async (req) => {
      requireInternal(req);
      const input = parse(SubscriberInput, req.body);
      await db.query(
        `INSERT INTO bus.subscribers (name, url, event_patterns) VALUES ($1,$2,$3)
         ON CONFLICT (name) DO UPDATE SET url = $2, event_patterns = $3, active = true`,
        [input.name, input.url, input.events],
      );
      await audit(db, "bus", {
        action: "subscriber.upsert", resourceType: "subscriber", resourceId: input.name,
        ip: clientIp(req.headers as any, req.ip), requestId: req.id,
      });
      return { ok: true };
    },
  });

  app.get("/v1/stats", {
    schema: { tags: ["events"], summary: "Event bus health snapshot" },
    handler: async (req) => {
      requireInternal(req);
      const rows = await db.query<any>(
        `SELECT
           (SELECT count(*)::int FROM bus.events WHERE received_at > now() - interval '24 hours') AS events_24h,
           (SELECT count(*)::int FROM bus.deliveries WHERE status = 'pending') AS pending_deliveries,
           (SELECT count(*)::int FROM bus.deliveries WHERE status = 'dead_letter') AS dead_letters,
           (SELECT count(*)::int FROM bus.deliveries WHERE status = 'delivered' AND delivered_at > now() - interval '24 hours') AS delivered_24h`,
      );
      return rows[0] ?? {};
    },
  });
}
