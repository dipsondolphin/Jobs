import type { FastifyInstance } from "fastify";
import { hmacSha256, safeEqual } from "./crypto.ts";
import { badRequest } from "./errors.ts";
import type { Database } from "./db.ts";

export interface ConsumedEvent {
  id: string;
  type: string;
  version: number;
  producer: string;
  occurredAt: string;
  tenantId: string | null;
  aggregateType: string;
  aggregateId: string;
  traceId: string | null;
  payload: Record<string, any>;
}

export type EventHandler = (event: ConsumedEvent) => Promise<void>;

export interface ConsumerOptions {
  db: Database;
  schema: string;
  secret: string;
  service: string;
  handlers: Record<string, EventHandler>;
}

/**
 * Idempotent inbox endpoint. Every service registers POST /v1/events/inbox and
 * handles only the events it cares about; duplicates are dropped by the
 * consumed_events ledger, so at-least-once delivery is safe.
 */
export function registerInbox(app: FastifyInstance, opts: ConsumerOptions): void {
  app.post("/v1/events/inbox", {
    schema: { tags: ["events"], summary: "Consume a signed domain event", security: [], hide: true },
    handler: async (req, reply) => {
      const raw = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
      const signature = req.headers["x-dexxa-signature"];
      if (typeof signature !== "string" || !safeEqual(hmacSha256(opts.secret, raw), signature)) {
        throw badRequest("Invalid event signature");
      }
      const event = JSON.parse(raw) as ConsumedEvent;
      if (!event?.id || !event?.type) throw badRequest("Malformed event");

      const handler = opts.handlers[event.type];
      if (!handler) {
        reply.code(202);
        return { ignored: true };
      }

      const seen = await opts.db.query<{ event_id: string }>(
        "SELECT event_id FROM " + JSON.stringify(opts.schema) + ".consumed_events WHERE event_id = $1",
        [event.id],
      );
      if (seen.length > 0) {
        reply.code(200);
        return { duplicate: true };
      }

      await handler(event);

      await opts.db.query(
        "INSERT INTO " + JSON.stringify(opts.schema) + ".consumed_events (event_id, type) VALUES ($1,$2) ON CONFLICT DO NOTHING",
        [event.id, event.type],
      );
      reply.code(202);
      return { ok: true };
    },
  });
}
