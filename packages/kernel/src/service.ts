import { randomBytes } from "node:crypto";
import Fastify, { type FastifyInstance, type FastifyRequest, type FastifyReply } from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import { ZodError } from "zod";
import { AppError, notFound, unauthorized } from "./errors.ts";
import { createLogger, type Logger } from "./logger.ts";
import { ulid } from "./ids.ts";
import { envInt } from "./env.ts";
import { bearerToken, type Principal, type TokenVerifier } from "./auth.ts";

declare module "fastify" {
  interface FastifyRequest {
    principal: Principal | null;
  }
}

export interface ServiceDefinition {
  name: string;
  version?: string;
  port: number;
  description: string;
  /** Register routes. Called after plugins are ready. */
  register: (app: FastifyInstance) => Promise<void>;
  /** Optional readiness checks (database, bus, upstream dependencies). */
  checks?: Array<{ name: string; check: () => Promise<boolean> }>;
  /** Optional shutdown hooks, run before the server closes. */
  onShutdown?: () => Promise<void>;
  /** Only enable when every request arrives through a proxy that overwrites X-Forwarded-For. */
  trustProxy?: boolean;
}

export interface RunningService {
  app: FastifyInstance;
  logger: Logger;
  close: () => Promise<void>;
}

const metrics = { requests: new Map<string, number>(), errors: 0, startedAt: Date.now(), latency: [] as number[] };

function metricKey(method: string, route: string, status: number) {
  return `${method}|${route}|${status}`;
}

export async function createService(def: ServiceDefinition): Promise<RunningService> {
  const logger = createLogger(def.name);
  const app = Fastify({
    loggerInstance: logger,
    trustProxy: def.trustProxy ?? (process.env.TRUST_FORWARDED_HEADERS === "true"),
    bodyLimit: 1_048_576,
    genReqId: (req) => {
      const header = req.headers["x-request-id"];
      if (typeof header === "string" && /^[\w.-]{8,128}$/.test(header)) return header;
      return `req_${ulid().toLowerCase()}`;
    },
  }) as unknown as FastifyInstance;

  app.decorateRequest("principal", null);

  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
  });

  const allowedOrigins = (process.env.CORS_ORIGINS ?? "http://localhost:3000,http://127.0.0.1:3000")
    .split(",").map((value) => value.trim()).filter(Boolean);
  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      return cb(null, allowedOrigins.includes(origin));
    },
    credentials: true,
    exposedHeaders: ["x-request-id", "idempotency-replayed"],
    maxAge: 600,
  });

  await app.register(rateLimit, {
    global: true,
    max: envInt("RATE_LIMIT_MAX", 300),
    timeWindow: envInt("RATE_LIMIT_WINDOW", 60_000),
    keyGenerator: (req) => {
      const auth = req.headers.authorization;
      return auth ? `tok:${auth.slice(-24)}` : (req.ip ?? "unknown");
    },
    errorResponseBuilder: () => ({
      type: "https://docs.dexxabyte.com/errors/rate_limited",
      title: "Rate Limited",
      status: 429,
      code: "rate_limited",
      detail: "Too many requests. Please retry shortly.",
    }),
  });

  await app.register(swagger, {
    openapi: {
      openapi: "3.1.0",
      info: {
        title: `Dexxa Jobs OS — ${def.name} service`,
        description: def.description,
        version: def.version ?? "1.0.0",
      },
      servers: [{ url: `http://127.0.0.1:${def.port}`, description: "Direct service endpoint" }],
      components: {
        securitySchemes: {
          bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
        },
      },
    },
  });

  app.addHook("onRequest", async (req, reply) => {
    reply.header("x-request-id", req.id);
    const incoming = req.headers["traceparent"];
    const matched = typeof incoming === "string" ? incoming.match(/^00-([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}$/) : null;
    const traceId = matched?.[1] ?? randomBytes(16).toString("hex");
    (req as any).traceId = traceId;
    reply.header("x-trace-id", traceId);
    const spanId = randomBytes(8).toString("hex");
    (req as any).spanId = spanId;
    reply.header("x-span-id", spanId);
    reply.header("x-content-type-options", "nosniff");
  });

  app.addHook("onResponse", async (req, reply) => {
    const route = req.routeOptions?.url ?? "unmatched";
    const key = metricKey(req.method, route, reply.statusCode);
    metrics.requests.set(key, (metrics.requests.get(key) ?? 0) + 1);
    if (reply.statusCode >= 500) metrics.errors += 1;
    const rt = reply.elapsedTime;
    metrics.latency.push(rt);
    if (metrics.latency.length > 500) metrics.latency.shift();
    if (reply.statusCode >= 400) {
      logger.info(
        { requestId: req.id, traceId: (req as any).traceId, spanId: (req as any).spanId, method: req.method, url: req.url, status: reply.statusCode, durationMs: Math.round(reply.elapsedTime) },
        "request completed",
      );
    }
  });

  app.get("/healthz", {
    schema: { tags: ["system"], summary: "Liveness probe" },
    handler: async () => ({
      status: "ok",
      service: def.name,
      version: def.version ?? "1.0.0",
      uptimeSeconds: Math.round(process.uptime()),
    }),
  });

  app.get("/readyz", {
    schema: { tags: ["system"], summary: "Readiness probe" },
    handler: async (_req, reply) => {
      const checks = await Promise.all(
        (def.checks ?? []).map(async (c) => {
          try {
            return { name: c.name, ok: await c.check() };
          } catch {
            return { name: c.name, ok: false };
          }
        }),
      );
      const ready = checks.every((c) => c.ok);
      reply.code(ready ? 200 : 503);
      return { ready, checks, service: def.name };
    },
  });

  app.get("/metrics", {
    schema: { tags: ["system"], summary: "Prometheus metrics" },
    handler: async (_req, reply) => {
      const lines: string[] = [
        "# HELP dexxa_http_requests_total Total HTTP requests by route and status",
        "# TYPE dexxa_http_requests_total counter",
      ];
      for (const [key, value] of metrics.requests) {
        const [method, route, status] = key.split("|");
        lines.push(`dexxa_http_requests_total{service="${def.name}",method="${method}",route="${route}",status="${status}"} ${value}`);
      }
      lines.push("# HELP dexxa_http_errors_total Total 5xx responses");
      lines.push("# TYPE dexxa_http_errors_total counter");
      lines.push(`dexxa_http_errors_total{service="${def.name}"} ${metrics.errors}`);
      const sorted = [...metrics.latency].sort((a, b) => a - b);
      const percentile = (value: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * value))] ?? 0;
      const p50 = percentile(0.5);
      const p95 = percentile(0.95);
      const p99 = percentile(0.99);
      lines.push("# HELP dexxa_request_duration_p50_ms Approximate p50 latency");
      lines.push("# TYPE dexxa_request_duration_p50_ms gauge");
      lines.push(`dexxa_request_duration_p50_ms{service="${def.name}"} ${p50.toFixed(2)}`);
      lines.push("# HELP dexxa_request_duration_p95_ms Approximate p95 latency");
      lines.push("# TYPE dexxa_request_duration_p95_ms gauge");
      lines.push(`dexxa_request_duration_p95_ms{service="${def.name}"} ${p95.toFixed(2)}`);
      lines.push("# HELP dexxa_request_duration_p99_ms Approximate p99 latency");
      lines.push("# TYPE dexxa_request_duration_p99_ms gauge");
      lines.push(`dexxa_request_duration_p99_ms{service="${def.name}"} ${p99.toFixed(2)}`);
      lines.push("# HELP dexxa_uptime_seconds Process uptime");
      lines.push("# TYPE dexxa_uptime_seconds gauge");
      lines.push(`dexxa_uptime_seconds{service="${def.name}"} ${((Date.now() - metrics.startedAt) / 1000).toFixed(0)}`);
      lines.push("# HELP dexxa_memory_rss_bytes Resident memory");
      lines.push("# TYPE dexxa_memory_rss_bytes gauge");
      lines.push(`dexxa_memory_rss_bytes{service="${def.name}"} ${process.memoryUsage().rss}`);
      reply.type("text/plain; version=0.0.4");
      return lines.join("\n") + "\n";
    },
  });

  app.get("/openapi.json", {
    schema: { tags: ["system"], summary: "OpenAPI 3.1 contract", hide: true },
    handler: async () => app.swagger(),
  });

  await def.register(app);

  app.setNotFoundHandler((req: FastifyRequest, reply: FastifyReply) => {
    reply.code(404).send(notFound(`No route for ${req.method} ${req.url}`).toProblem(req.id));
  });

  app.setErrorHandler((error: any, req, reply) => {
    if (error instanceof AppError) {
      reply.code(error.status).send(error.toProblem(req.id));
      return;
    }
    if (error instanceof ZodError) {
      reply.code(422).send({
        type: "https://docs.dexxabyte.com/errors/validation_failed",
        title: "Validation Failed",
        status: 422,
        code: "validation_failed",
        errors: error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        requestId: req.id,
      });
      return;
    }
    // Framework-thrown 4xx (rate limiting, payload limits) keep their real status.
    const httpStatus = typeof error?.statusCode === "number" ? error.statusCode : typeof error?.status === "number" ? error.status : undefined;
    if (httpStatus && httpStatus >= 400 && httpStatus < 500) {
      reply.code(httpStatus).send({
        type: "https://docs.dexxabyte.com/errors/" + (error.code ?? "request_rejected"),
        title: error.title ?? "Request Rejected",
        status: httpStatus,
        code: error.code ?? "request_rejected",
        detail: error.detail ?? "The request was rejected.",
        requestId: req.id,
      });
      return;
    }

    if (error.validation) {
      reply.code(400).send({
        type: "https://docs.dexxabyte.com/errors/bad_request",
        title: "Bad Request",
        status: 400,
        code: "bad_request",
        detail: error.message,
        requestId: req.id,
      });
      return;
    }
    req.log.error({ err: error, requestId: req.id }, "unhandled error");
    reply.code(error.statusCode ?? 500).send({
      type: "https://docs.dexxabyte.com/errors/internal_error",
      title: "Internal Server Error",
      status: 500,
      code: "internal_error",
      detail: "An unexpected error occurred. Quote the request id when contacting support.",
      requestId: req.id,
    });
  });

  await app.ready();

  let closed = false;
  const shutdown = async (signal: string) => {
    if (closed) return;
    closed = true;
    logger.info({ signal }, "shutting down");
    const force = setTimeout(() => process.exit(1), 10_000);
    force.unref();
    try {
      if (def.onShutdown) await def.onShutdown();
      await app.close();
      process.exit(0);
    } catch (err) {
      logger.error({ err }, "shutdown failed");
      process.exit(1);
    }
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("unhandledRejection", (reason) => logger.error({ reason }, "unhandled rejection"));

  if (process.env.NODE_ENV === "production") {
    const secret = process.env.EVENT_SIGNING_SECRET ?? "";
    if (!secret || secret === "dev-only-secret" || secret.length < 32) {
      throw new Error("EVENT_SIGNING_SECRET must be at least 32 random characters in production");
    }
  }

  const host = process.env.HOST ?? "127.0.0.1";
  await app.listen({ port: def.port, host });
  logger.info({ port: def.port }, `${def.name} listening`);

  return {
    app,
    logger,
    close: async () => {
      if (def.onShutdown) await def.onShutdown();
      await app.close();
    },
  };
}

/** Route-level authentication helpers bound to one verifier. */
export function authHelpers(verifier: TokenVerifier) {
  const cache = new WeakMap<FastifyRequest, Principal | null>();

  async function resolve(req: FastifyRequest): Promise<Principal | null> {
    if (cache.has(req)) return cache.get(req) ?? null;
    const token = bearerToken(req.headers.authorization);
    if (!token) {
      cache.set(req, null);
      return null;
    }
    const principal = await verifier.verify(token);
    cache.set(req, principal);
    return principal;
  }

  return {
    optional: resolve,
    async required(req: FastifyRequest): Promise<Principal> {
      const p = await resolve(req);
      if (!p) throw unauthorized();
      return p;
    },
    clear(req: FastifyRequest) {
      cache.delete(req);
    },
  };
}
