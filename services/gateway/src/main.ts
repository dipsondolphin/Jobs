import { createService, envInt, loadDotEnv, optionalEnv, createLogger, AppError } from "@dexxa/kernel";

loadDotEnv();
const log = createLogger("gateway");
const PORT = envInt("GATEWAY_PORT", 4000);

const SERVICES = {
  identity: { url: optionalEnv("IDENTITY_URL") ?? "http://127.0.0.1:4001", prefix: "/v1" },
  employers: { url: optionalEnv("EMPLOYERS_URL") ?? "http://127.0.0.1:4002", prefix: "/v1" },
  jobs: { url: optionalEnv("JOBS_URL") ?? "http://127.0.0.1:4003", prefix: "/v1" },
  search: { url: optionalEnv("SEARCH_URL") ?? "http://127.0.0.1:4004", prefix: "/v1" },
  candidates: { url: optionalEnv("CANDIDATES_URL") ?? "http://127.0.0.1:4005", prefix: "/v1" },
  ats: { url: optionalEnv("ATS_URL") ?? "http://127.0.0.1:4006", prefix: "/v1" },
  universities: { url: optionalEnv("UNIVERSITIES_URL") ?? "http://127.0.0.1:4007", prefix: "/v1" },
  career: { url: optionalEnv("CAREER_URL") ?? "http://127.0.0.1:4008", prefix: "/v1" },
  notifications: { url: optionalEnv("NOTIFICATIONS_URL") ?? "http://127.0.0.1:4009", prefix: "/v1" },
  billing: { url: optionalEnv("BILLING_URL") ?? "http://127.0.0.1:4010", prefix: "/v1" },
  referrals: { url: optionalEnv("REFERRALS_URL") ?? "http://127.0.0.1:4012", prefix: "/v1" },
  salaries: { url: optionalEnv("SALARIES_URL") ?? "http://127.0.0.1:4013", prefix: "/v1" },
  config: { url: optionalEnv("CONFIG_URL") ?? "http://127.0.0.1:4014", prefix: "/v1" },
} as const;

type ServiceName = keyof typeof SERVICES;

/** Longest-prefix routing table. Order matters: more specific paths first. */
const ROUTES: Array<{ prefix: string; service: ServiceName; strip: string }> = [
  { prefix: "/api/v1/developer", service: "identity", strip: "/api/v1/developer" },
  { prefix: "/api/v1/oauth", service: "identity", strip: "/api/v1/oauth" },
  { prefix: "/api/v1/scim", service: "identity", strip: "/api/v1/scim" },
  { prefix: "/api/v1/auth", service: "identity", strip: "/api/v1/auth" },
  { prefix: "/api/v1/candidates", service: "candidates", strip: "/api/v1/candidates" },
  { prefix: "/api/v1/admin/review-anomalies", service: "employers", strip: "/api/v1/admin/review-anomalies" },
  { prefix: "/api/v1/admin/review-disputes", service: "employers", strip: "/api/v1/admin/review-disputes" },
  { prefix: "/api/v1/reviews", service: "employers", strip: "/api/v1/reviews" },
  { prefix: "/api/v1/employers", service: "employers", strip: "/api/v1/employers" },
  { prefix: "/api/v1/organisations", service: "jobs", strip: "/api/v1/organisations" },
  { prefix: "/api/v1/jobs", service: "jobs", strip: "/api/v1/jobs" },
  { prefix: "/api/v1/assessments", service: "ats", strip: "/api/v1/assessments" },
  { prefix: "/api/v1/applications", service: "ats", strip: "/api/v1/applications" },
  { prefix: "/api/v1/invitations", service: "ats", strip: "/api/v1/invitations" },
  { prefix: "/api/v1/interviews", service: "ats", strip: "/api/v1/interviews" },
  { prefix: "/api/v1/offers", service: "ats", strip: "/api/v1/offers" },
  { prefix: "/api/v1/org/events", service: "career", strip: "/api/v1/org/events" },
  { prefix: "/api/v1/org/questions", service: "jobs", strip: "/api/v1/org/questions" },
  { prefix: "/api/v1/orgs", service: "identity", strip: "/api/v1/orgs" },
  { prefix: "/api/v1/ads", service: "jobs", strip: "/api/v1/ads" },
  { prefix: "/api/v1/org/ads", service: "jobs", strip: "/api/v1/org/ads" },
  { prefix: "/api/v1/admin/ads/attribution", service: "ats", strip: "/api/v1/admin/ads/attribution" },
  { prefix: "/api/v1/admin/ads", service: "jobs", strip: "/api/v1/admin/ads" },
  { prefix: "/api/v1/org", service: "ats", strip: "/api/v1/org" },
  { prefix: "/api/v1/search", service: "search", strip: "/api/v1/search" },
  { prefix: "/api/v1/universities", service: "universities", strip: "/api/v1/universities" },
  { prefix: "/api/v1/cohorts", service: "universities", strip: "/api/v1/cohorts" },
  { prefix: "/api/v1/events", service: "career", strip: "/api/v1/events" },
  { prefix: "/api/v1/career", service: "career", strip: "/api/v1/career" },
  { prefix: "/api/v1/support", service: "notifications", strip: "/api/v1/support" },
  { prefix: "/api/v1/admin/support", service: "notifications", strip: "/api/v1/admin/support" },
  { prefix: "/api/v1/notifications", service: "notifications", strip: "/api/v1/notifications" },
  { prefix: "/api/v1/billing", service: "billing", strip: "/api/v1/billing" },
  { prefix: "/api/v1/referrals", service: "referrals", strip: "/api/v1/referrals" },
  { prefix: "/api/v1/salaries", service: "salaries", strip: "/api/v1/salaries" },
  { prefix: "/api/v1/content", service: "config", strip: "/api/v1/content" },
  { prefix: "/api/v1/admin/content", service: "config", strip: "/api/v1/admin/content" },
  { prefix: "/api/v1/automation", service: "config", strip: "/api/v1/automation" },
  { prefix: "/api/v1/admin/automation", service: "config", strip: "/api/v1/admin/automation" },
  { prefix: "/api/v1/ai", service: "config", strip: "/api/v1/ai" },
  { prefix: "/api/v1/settings", service: "config", strip: "/api/v1/settings" },
  { prefix: "/api/v1/admin/db", service: "config", strip: "/api/v1/admin/db" },
  { prefix: "/api/v1/admin/ai", service: "config", strip: "/api/v1/admin/ai" },
  { prefix: "/api/v1/admin/analytics", service: "ats", strip: "/api/v1/admin/analytics" },
  { prefix: "/api/v1/admin/keys", service: "identity", strip: "/api/v1/admin/keys" },
  { prefix: "/api/v1/admin/retention", service: "identity", strip: "/api/v1/admin/retention" },
  { prefix: "/api/v1/admin/incidents", service: "identity", strip: "/api/v1/admin/incidents" },
  { prefix: "/api/v1/admin/dsar", service: "identity", strip: "/api/v1/admin/dsar" },
  { prefix: "/api/v1/admin/users", service: "identity", strip: "/api/v1/admin/users" },
  { prefix: "/api/v1/admin/audit", service: "identity", strip: "/api/v1/admin/audit" },
  { prefix: "/api/v1/admin/stats", service: "identity", strip: "/api/v1/admin/stats" },
  { prefix: "/api/v1/admin/verifications", service: "employers", strip: "/api/v1/admin/verifications" },
  { prefix: "/api/v1/admin/organisations", service: "employers", strip: "/api/v1/admin/organisations" },
  { prefix: "/api/v1/admin/jobs", service: "jobs", strip: "/api/v1/admin/jobs" },
  { prefix: "/api/v1/admin/redemptions", service: "referrals", strip: "/api/v1/admin/redemptions" },
  { prefix: "/api/v1/admin/referrals", service: "referrals", strip: "/api/v1/admin/referrals" },
  { prefix: "/api/v1/admin/notifications", service: "notifications", strip: "/api/v1/admin/notifications" },
  { prefix: "/api/v1/admin/notification-templates", service: "notifications", strip: "/api/v1/admin/notification-templates" },
  { prefix: "/api/v1/public", service: "candidates", strip: "/api/v1" },
  { prefix: "/api/v1/newsletter", service: "notifications", strip: "/api/v1/newsletter" },
  { prefix: "/api/v1/admin/search", service: "search", strip: "/api/v1/admin/search" },
  { prefix: "/api/v1/admin/custom-roles", service: "identity", strip: "/api/v1/admin/custom-roles" },
  { prefix: "/api/v1/admin/abac-policies", service: "identity", strip: "/api/v1/admin/abac-policies" },
  { prefix: "/api/v1/admin/authorize", service: "identity", strip: "/api/v1/admin/authorize" },
  { prefix: "/api/v1/admin/access-reviews", service: "identity", strip: "/api/v1/admin/access-reviews" },
];

const HOP_BY_HOP = new Set(["host", "connection", "content-length", "accept-encoding", "transfer-encoding", "keep-alive"]);

function resolveRoute(pathname: string) {
  return ROUTES.find((r) => pathname === r.prefix || pathname.startsWith(r.prefix + "/"))
    ?? ROUTES.find((r) => pathname.startsWith(r.prefix + "?"));
}

async function timedFetch(url: string, init: RequestInit, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = performance.now();
  try {
    return { res: await fetch(url, { ...init, signal: controller.signal }), ms: Math.round(performance.now() - started) };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const service = await createService({
    name: "gateway",
    version: "1.0.0",
    port: PORT,
    description: "Edge API gateway: path routing, correlation, rate limiting, health aggregation and per-service failure isolation.",
    trustProxy: process.env.TRUST_FORWARDED_HEADERS === "true",
    register: async (app) => {
      app.addContentTypeParser("application/json", { parseAs: "string" }, (_req, body, done) => done(null, body));

      const allowedOrigins = (process.env.CORS_ORIGINS ?? "http://localhost:3000,http://127.0.0.1:3000")
        .split(",").map((value) => value.trim()).filter(Boolean);

      app.addHook("onRequest", async (req, reply) => {
        reply.header("x-gateway", "dexxa-jobs-os");
        reply.header("x-request-id", req.id);
        const origin = req.headers.origin;
        if (origin && allowedOrigins.includes(origin)) {
          reply.header("access-control-allow-origin", origin);
          reply.header("access-control-allow-credentials", "true");
          reply.header("vary", "Origin");
        }
        reply.header("access-control-allow-headers", "authorization,content-type,idempotency-key,x-request-id");
        reply.header("access-control-allow-methods", "GET,POST,PATCH,PUT,DELETE,OPTIONS");
        if (req.method === "OPTIONS") {
          reply.code(204).send();
        }
      });

      app.get("/api/v1/status", {
        schema: { tags: ["system"], summary: "Aggregated health of every service", security: [] },
        handler: async () => {
          const entries = await Promise.all(
            (Object.entries(SERVICES) as Array<[ServiceName, { url: string }]>).map(async ([name, def]) => {
              try {
                const { res, ms } = await timedFetch(def.url + "/healthz", {}, 2500);
                if (!res.ok) return { name, status: "down", latencyMs: ms };
                const body: any = await res.json().catch(() => ({}));
                return { name, status: "up", latencyMs: ms, version: body.version };
              } catch {
                return { name, status: "down", latencyMs: null };
              }
            }),
          );
          const down = entries.filter((e) => e.status === "down").map((e) => e.name);
          return {
            status: down.length === 0 ? "operational" : down.length === entries.length ? "major_outage" : "partial_outage",
            services: entries,
            unavailable: down,
            checkedAt: new Date().toISOString(),
          };
        },
      });

      app.get("/api/v1/openapi.json", {
        schema: { tags: ["system"], summary: "Merged API contract across all services", security: [] },
        handler: async () => {
          const settled = await Promise.allSettled(
            (Object.entries(SERVICES) as Array<[ServiceName, { url: string }]>).map(async ([name, def]) => {
              const { res } = await timedFetch(def.url + "/openapi.json", {}, 4000);
              if (!res.ok) throw new Error(name);
              return { name, spec: (await res.json()) as any };
            }),
          );
          const paths: Record<string, any> = {};
          const failed: string[] = [];
          for (const result of settled) {
            if (result.status === "rejected") { failed.push(String(result.reason?.message ?? "unknown")); continue; }
            for (const [p, operations] of Object.entries(result.value.spec.paths ?? {})) {
              paths["/api" + p] = operations;
            }
          }
          return {
            openapi: "3.1.0",
            info: { title: "Dexxa Jobs OS Platform API", version: "1.0.0", description: "Aggregated from every running service. Unavailable services are listed in x-unavailable-services." },
            servers: [{ url: "http://127.0.0.1:" + PORT }],
            components: { securitySchemes: { bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" } } },
            paths,
            "x-unavailable-services": failed,
          };
        },
      });

      app.get("/api/v1/home", {
        schema: { tags: ["system"], summary: "Homepage payload with partial-failure tolerance", security: [] },
        handler: async () => {
          const [jobsResult, companiesResult, statsResult] = await Promise.allSettled([
            timedFetch(SERVICES.search.url + "/v1/search/jobs?limit=6&sort=recent", {}, 3500).then((r) => r.res.json()),
            timedFetch(SERVICES.employers.url + "/v1/employers?limit=6", {}, 3500).then((r) => r.res.json()),
            timedFetch(SERVICES.jobs.url + "/healthz", {}, 2000).then((r) => r.res.json()),
          ]);
          return {
            featuredJobs: jobsResult.status === "fulfilled" ? (jobsResult.value as any).jobs ?? [] : [],
            companies: companiesResult.status === "fulfilled" ? (companiesResult.value as any).organisations ?? [] : [],
            degraded: [jobsResult, companiesResult, statsResult].some((r) => r.status === "rejected"),
          };
        },
      });

      app.route({
        method: ["GET", "POST", "PATCH", "PUT", "DELETE"],
        url: "/api/v1/*",
        schema: { tags: ["proxy"], summary: "Routed platform request", security: [] },
        handler: async (req, reply) => {
          const pathname = req.url.split("?")[0] ?? req.url;
          const match = resolveRoute(pathname);
          if (!match) {
            reply.code(404).send({
              type: "https://docs.dexxabyte.com/errors/route_not_found",
              title: "Route Not Found", status: 404, code: "route_not_found",
              detail: "No platform service owns " + pathname, requestId: req.id,
            });
            return;
          }

          const def = SERVICES[match.service];
          // The gateway owns the /api prefix; services expose /v1/...
          const suffix = "/v1" + pathname.slice("/api/v1".length);
          const queryIndex = req.url.indexOf("?");
          const query = queryIndex >= 0 ? req.url.slice(queryIndex) : "";
          const target = def.url + suffix + query;

          // Cloudflare always wins; otherwise trust X-Forwarded-For only when the deployment declares a trusted proxy.
          const forwarded = req.headers["x-forwarded-for"];
          const observedIp = (typeof req.headers["cf-connecting-ip"] === "string" ? req.headers["cf-connecting-ip"] : undefined)
            ?? (process.env.TRUST_FORWARDED_HEADERS === "true" && typeof forwarded === "string" ? forwarded.split(",")[0].trim() : undefined)
            ?? (req.socket?.remoteAddress ?? "0.0.0.0");
          const headers: Record<string, string> = {
            "x-request-id": req.id,
            "x-forwarded-for": observedIp,
            "x-gateway-service": match.service,
          };
          for (const [key, value] of Object.entries(req.headers)) {
            if (HOP_BY_HOP.has(key.toLowerCase())) continue;
            if (key.toLowerCase() === "x-request-id") continue;
            if (key.toLowerCase() === "x-forwarded-for" || key.toLowerCase() === "cf-connecting-ip") continue;
            if (typeof value === "string") headers[key] = value;
          }

          const init: RequestInit = { method: req.method, headers };
          if (req.method !== "GET" && req.method !== "DELETE" && req.body !== undefined) {
            init.body = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
          }

          try {
            const { res, ms } = await timedFetch(target, init, 10_000);
            const contentType = res.headers.get("content-type") ?? "application/json";
            const textual = /^(application\/(json|problem\+json)|text\/)/i.test(contentType);
            reply.code(res.status).header("content-type", contentType).header("x-upstream-ms", String(ms));
            if (textual) {
              reply.send(await res.text());
            } else {
              reply.send(Buffer.from(await res.arrayBuffer()));
            }
          } catch (err) {
            log.warn({ service: match.service, path: pathname, err: (err as Error).message }, "upstream unavailable");
            reply.code(503).send({
              type: "https://docs.dexxabyte.com/errors/dependency_unavailable",
              title: "Service Unavailable", status: 503, code: "dependency_unavailable",
              detail: "The " + match.service + " service is temporarily unavailable. Other areas of the platform remain fully operational.",
              requestId: req.id,
            });
          }
        },
      });

      app.get("/api/v1/", { schema: { tags: ["system"], summary: "API index", security: [] }, handler: async () => ({
        name: "Dexxa Jobs OS API", version: "v1",
        routes: ROUTES.map((r) => ({ prefix: r.prefix, service: r.service })),
        docs: "/api/v1/openapi.json", status: "/api/v1/status",
      }) });
    },
  });
  service.app.log.info("gateway ready");
}

main().catch((err) => { log.error({ err }, "gateway failed to start"); process.exit(1); });
