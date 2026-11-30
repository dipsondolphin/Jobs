import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";
import {
  authHelpers, createDatabase, createService, createTokenVerifier, emitEvent, envInt, loadDotEnv,
  newId, optionalEnv, parse, registerInbox, requirePermission, runMigrations, sharedTablesSQL,
  startOutboxPublisher, createLogger, forbidden, notFound, audit, randomToken, badRequest,
  backgroundWorkersEnabled,
} from "@dexxa/kernel";
import { initializeWithFailover, isConfigured, refundPayment, resolveProvider, verifyWebhook } from "./providers.ts";

loadDotEnv();
const log = createLogger("billing");
const PORT = envInt("BILLING_PORT", 4010);
const SCHEMA = "billing";
const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "migrations");

const PLANS: Array<[string, string, string, number, number, string, string]> = [
  ["NG", "job_post", "Standard job posting", 5000, 0.075, "NGN", "job"],
  ["NG", "job_featured", "Featured job posting", 15000, 0.075, "NGN", "job"],
  ["NG", "job_sponsored", "Sponsored job posting", 25000, 0.075, "NGN", "job"],
  ["NG", "starter", "Starter subscription", 25000, 0.075, "NGN", "month"],
  ["NG", "growth", "Growth subscription", 75000, 0.075, "NGN", "month"],
  ["NG", "enterprise", "Enterprise subscription", 250000, 0.075, "NGN", "month"],
  ["US", "job_post", "Standard job posting", 99, 0, "USD", "job"],
  ["US", "starter", "Starter subscription", 199, 0, "USD", "month"],
  ["GB", "job_post", "Standard job posting", 79, 0.2, "GBP", "job"],
  ["GB", "starter", "Starter subscription", 149, 0.2, "GBP", "month"],
];

async function main() {
  const db = await createDatabase({ service: SCHEMA, dataDir: path.resolve("var/data/billing") });
  await runMigrations(db, migrationsDir, SCHEMA);
  await db.exec(sharedTablesSQL(SCHEMA));

  const count = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM billing.pricing_rules");
  if ((count[0]?.n ?? 0) === 0) {
    for (const [country, code, name, amount, tax, currency, unit] of PLANS) {
      await db.query(
        "INSERT INTO billing.pricing_rules (id, country, code, name, currency, amount, unit, tax_rate) " +
          "VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING",
        [newId("pr"), country, code, name, currency, amount, unit, tax],
      );
    }
    await db.query("INSERT INTO billing.promotions (code, discount_percent, description) VALUES ('LAUNCH10', 10, 'Launch promotion') ON CONFLICT DO NOTHING");
    log.info("pricing rules seeded");
  }

  const issuer = optionalEnv("JWT_ISSUER") ?? "http://127.0.0.1:4001";
  const identityUrl = optionalEnv("IDENTITY_URL") ?? "http://127.0.0.1:4001";
  const internalSecret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
  const busUrl = optionalEnv("BUS_URL") ?? "http://127.0.0.1:4011";
  const verifier = createTokenVerifier({ issuer, jwksUrl: identityUrl + "/.well-known/jwks.json" });
  const publisher = startOutboxPublisher({ db, schema: SCHEMA, service: SCHEMA, busUrl, secret: internalSecret });

  async function quote(input: { country: string; code: string; quantity: number; promoCode?: string }) {
    const rows = await db.query<any>(
      "SELECT * FROM billing.pricing_rules WHERE country = $1 AND code = $2 AND active = true " +
        "AND effective_from <= current_date AND (effective_to IS NULL OR effective_to >= current_date) " +
        "ORDER BY version DESC LIMIT 1", [input.country, input.code],
    );
    const rule = rows[0];
    if (!rule) throw notFound("No pricing rule for that country and product");
    const subtotal = rule.amount * input.quantity;
    let discount = 0;
    let appliedCode: string | null = null;
    if (input.promoCode) {
      const promo = await db.query<any>(
        "SELECT * FROM billing.promotions WHERE upper(code) = upper($1) AND active = true AND (expires_at IS NULL OR expires_at > now())", [input.promoCode],
      );
      if (promo[0]) {
        discount = Math.round(subtotal * (Number(promo[0].discount_percent) / 100));
        appliedCode = promo[0].code;
      }
    }
    const taxable = subtotal - discount;
    const tax = Math.round(taxable * Number(rule.tax_rate));
    return {
      currency: rule.currency,
      pricingVersion: rule.version,
      lineItems: [{ code: rule.code, name: rule.name, unitAmount: rule.amount, quantity: input.quantity, amount: subtotal }],
      subtotal, discount, appliedCode, taxRate: Number(rule.tax_rate), tax, total: taxable + tax,
      taxNote: "Tax is calculated from the versioned country rule effective on the quote date.",
    };
  }

  const service = await createService({
    name: "billing",
    version: "1.0.0",
    port: PORT,
    description: "Rule-based pricing, quotes, subscriptions, invoices and payment reconciliation.",
    checks: [{ name: "database", check: () => db.ping() }],
    onShutdown: async () => { publisher.stop(); await db.close(); },
    register: async (app) => {
      const helpers = authHelpers(verifier);

      registerInbox(app, {
        db, schema: SCHEMA, secret: internalSecret, service: SCHEMA,
        handlers: {
          "assessment.invited": async (evt) => {
            await db.query("INSERT INTO billing.usage_charges (id, organisation_id, description, amount, currency, source) VALUES ($1,$2,$3,$4,$5,'assessment')",
              [newId("chg"), evt.payload.organisationId, "Assessment invite", Number(evt.payload.amount ?? 500), evt.payload.currency ?? "NGN"]);
          },
          "job.published": async (evt) => {
            await db.query(
              "INSERT INTO billing.audit_log (id, action, resource_type, resource_id, metadata) VALUES ($1,'job.published','job',$2,$3::jsonb)",
              [newId("aud"), evt.aggregateId, JSON.stringify({ organisationId: evt.payload.organisationId ?? null })],
            );
          },
        },
      });

      app.post("/v1/billing/internal/ticket-payment", {
        schema: { tags: ["billing"], summary: "Internal event ticket payment", security: [] },
        handler: async (req, reply) => {
          const secret = optionalEnv("EVENT_SIGNING_SECRET");
          if (!secret || req.headers["x-internal-secret"] !== secret) throw forbidden("Internal only");
          const input = parse(z.object({ userId: z.string(), amount: z.number().int().positive(), currency: z.string().length(3).default("NGN"), reference: z.string().min(4).max(120) }), req.body);
          const id = newId("pay");
          await db.query("INSERT INTO billing.payment_intents (id, organisation_id, provider, amount, currency, status, reference, sandbox, paid_at) VALUES ($1,$2,'mock',$3,$4,'paid',$5,true,now()) ON CONFLICT (reference) DO NOTHING",
            [id, "ticket:" + input.userId, input.amount, input.currency.toUpperCase(), input.reference]);
          reply.code(201);
          return { id, status: "paid", provider: "mock" };
        },
      });

      app.get("/v1/billing/plans", {
        schema: { tags: ["billing"], summary: "Active price list by country", security: [] },
        handler: async (req) => {
          const country = String((req.query as any).country ?? "NG").toUpperCase();
          const rows = await db.query(
            "SELECT code, name, currency, amount, unit, tax_rate, version FROM billing.pricing_rules " +
              "WHERE country = $1 AND active = true ORDER BY unit DESC, amount ASC", [country],
          );
          return { country, plans: rows };
        },
      });

      app.post("/v1/billing/quote", {
        schema: { tags: ["billing"], summary: "Calculate a quote from versioned pricing rules", security: [] },
        handler: async (req) => {
          const input = parse(z.object({
            country: z.string().length(2).default("NG"),
            code: z.enum(["job_post", "job_featured", "job_sponsored", "starter", "growth", "enterprise"]).default("job_post"),
            quantity: z.number().int().min(1).max(100).default(1),
            promoCode: z.string().max(30).optional(),
          }), req.body);
          return { quote: await quote({ country: input.country.toUpperCase(), code: input.code, quantity: input.quantity, promoCode: input.promoCode }) };
        },
      });

      app.post("/v1/billing/subscriptions", {
        schema: { tags: ["billing"], summary: "Start a subscription (mock provider until keys configured)" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          if (!principal.organisationId) throw forbidden("An organisation is required");
          const input = parse(z.object({
            planCode: z.enum(["starter", "growth", "enterprise"]),
            interval: z.enum(["month", "year"]).default("month"),
            trialDays: z.number().int().min(0).max(60).default(0),
            seats: z.number().int().min(1).max(10000).default(1),
          }), req.body);
          const q = await quote({ country: "NG", code: input.planCode, quantity: 1 });
          const id = newId("sub");
          await db.transaction(async (tx) => {
            await tx.query(
              "INSERT INTO billing.subscriptions (id, organisation_id, plan_code, currency, amount, interval, seats, status, trial_ends_at, current_period_end) " +
                "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, CASE WHEN $7 > 0 THEN now() + ($7 || ' days')::interval ELSE now() + interval '1 month' END) " +
                "ON CONFLICT DO NOTHING",
              [id, principal.organisationId, input.planCode, q.currency, q.total, input.interval, input.seats, input.trialDays > 0 ? "trialing" : "active", input.trialDays > 0 ? new Date(Date.now() + input.trialDays * 86400000).toISOString() : null],
            );
            const invoiceId = newId("inv");
            const number = "INV-" + new Date().toISOString().slice(0, 7).replace("-", "") + "-" + invoiceId.slice(-6).toUpperCase();
            await tx.query(
              "INSERT INTO billing.invoices (id, organisation_id, subscription_id, amount, currency, status, number, billing_email, due_at, tax_amount) " +
                "VALUES ($1,$2,$3,$4,$5,'open',$6,$7, now() + interval '14 days', $8)",
              [invoiceId, principal.organisationId, id, q.total, q.currency, number, principal.email, q.tax],
            );
            await emitEvent(tx, SCHEMA, SCHEMA, {
              type: "subscription.activated", aggregateType: "subscription", aggregateId: id,
              payload: { subscriptionId: id, organisationId: principal.organisationId, planCode: input.planCode, amount: q.total, currency: q.currency },
            });
          });
          reply.code(201);
          return { subscriptionId: id, amount: q.total, currency: q.currency, provider: "mock" };
        },
      });

      app.get("/v1/billing/subscriptions/summary", {
        schema: { tags: ["billing"], summary: "Subscription metrics" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.read");
          const rows = await db.query<any>(
            "SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'active')::int AS active, count(*) FILTER (WHERE status = 'trialing')::int AS trialing, " +
              "count(*) FILTER (WHERE status = 'past_due')::int AS past_due, count(*) FILTER (WHERE cancel_at_period_end)::int AS cancelling, " +
              "COALESCE(sum(amount) FILTER (WHERE status = 'active' AND interval = 'month'),0)::int AS mrr " +
              "FROM billing.subscriptions WHERE organisation_id = $1",
            [principal.organisationId],
          );
          return rows[0] ?? { total: 0, active: 0, trialing: 0, past_due: 0, cancelling: 0, mrr: 0 };
        },
      });

      app.get("/v1/billing/subscriptions/me", {
        schema: { tags: ["billing"], summary: "My organisation subscription" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query("SELECT * FROM billing.subscriptions WHERE organisation_id = $1 ORDER BY created_at DESC LIMIT 1", [principal.organisationId]);
          return { subscription: rows[0] ?? null };
        },
      });

      app.post("/v1/billing/subscriptions/:id/cancel", {
        schema: { tags: ["billing"], summary: "Cancel a subscription" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          const input = parse(z.object({ atPeriodEnd: z.boolean().default(true) }), req.body);
          await db.query("UPDATE billing.subscriptions SET status = $3, cancel_at_period_end = $4, cancelled_at = CASE WHEN $4 THEN NULL ELSE now() END, updated_at = now() WHERE id = $1 AND organisation_id = $2",
            [(req.params as any).id, principal.organisationId, input.atPeriodEnd ? "active" : "cancelled", input.atPeriodEnd]);
          await audit(db, SCHEMA, { actorId: principal.userId, tenantId: principal.tenantId, action: "subscription.cancel_requested", resourceType: "subscription", resourceId: (req.params as any).id, requestId: req.id });
          return { cancelled: true, atPeriodEnd: input.atPeriodEnd };
        },
      });

      app.post("/v1/billing/subscriptions/:id/reactivate", {
        schema: { tags: ["billing"], summary: "Reactivate a subscription" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          await db.query("UPDATE billing.subscriptions SET status = 'active', cancel_at_period_end = false, cancelled_at = NULL, updated_at = now() WHERE id = $1 AND organisation_id = $2", [(req.params as any).id, principal.organisationId]);
          await audit(db, SCHEMA, { actorId: principal.userId, tenantId: principal.tenantId, action: "subscription.reactivated", resourceType: "subscription", resourceId: (req.params as any).id, requestId: req.id });
          return { reactivated: true };
        },
      });

      app.get("/v1/billing/addons", {
        schema: { tags: ["billing"], summary: "Available add-ons", security: [] },
        handler: async () => ({ addons: await db.query("SELECT code, name, currency, amount, interval FROM billing.addons WHERE active = true ORDER BY amount"), bundles: await db.query("SELECT code, name, addon_codes, discount_percent FROM billing.bundles WHERE active = true") }),
      });

      app.get("/v1/billing/subscriptions/:id/addons", {
        schema: { tags: ["billing"], summary: "Subscription add-ons" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.read");
          return { addons: await db.query("SELECT a.addon_code, a.quantity, a.status, d.name, d.amount, d.currency FROM billing.subscription_addons a JOIN billing.addons d ON d.code = a.addon_code WHERE a.subscription_id = $1 AND a.status = 'active'", [(req.params as any).id]) };
        },
      });

      app.post("/v1/billing/subscriptions/:id/addons", {
        schema: { tags: ["billing"], summary: "Attach an add-on" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          const input = parse(z.object({ addonCode: z.string().min(2), quantity: z.number().int().min(1).max(100).default(1) }), req.body);
          const addon = await db.query<any>("SELECT code FROM billing.addons WHERE code = $1 AND active = true", [input.addonCode]);
          if (!addon[0]) throw notFound("Add-on not found");
          await db.query("INSERT INTO billing.subscription_addons (subscription_id, addon_code, quantity) VALUES ($1,$2,$3) ON CONFLICT (subscription_id, addon_code) DO UPDATE SET quantity = $3, status = 'active'", [(req.params as any).id, input.addonCode, input.quantity]);
          reply.code(201);
          return { attached: true };
        },
      });

      app.delete("/v1/billing/subscriptions/:id/addons/:code", {
        schema: { tags: ["billing"], summary: "Remove an add-on" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          await db.query("UPDATE billing.subscription_addons SET status = 'removed' WHERE subscription_id = $1 AND addon_code = $2", [(req.params as any).id, (req.params as any).code]);
          return { removed: true };
        },
      });

      app.post("/v1/billing/subscriptions/:id/change-plan", {
        schema: { tags: ["billing"], summary: "Change subscription plan" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          const input = parse(z.object({ planCode: z.enum(["starter", "growth", "enterprise"]), interval: z.enum(["month", "year"]).default("month"), grandfather: z.boolean().default(false) }), req.body);
          const q = await quote({ country: "NG", code: input.planCode, quantity: 1 });
          const base = Number((q as any).amount ?? (q as any).total ?? 0);
          const amount = input.interval === "year" ? Math.round(base * 12 * 0.8) : base;
          const current = await db.query<any>("SELECT amount, currency, current_period_end FROM billing.subscriptions WHERE id = $1 AND organisation_id = $2", [(req.params as any).id, principal.organisationId]);
          const effectiveAmount = input.grandfather ? Number(current[0]?.amount ?? amount) : amount;
          await db.query("UPDATE billing.subscriptions SET plan_code = $3, interval = $4, amount = $5, grandfathered = $6, cancel_at_period_end = false, updated_at = now() WHERE id = $1 AND organisation_id = $2",
            [(req.params as any).id, principal.organisationId, input.planCode, input.interval, effectiveAmount, input.grandfather]);
          await audit(db, SCHEMA, { actorId: principal.userId, tenantId: principal.tenantId, action: "subscription.plan_changed", resourceType: "subscription", resourceId: (req.params as any).id, requestId: req.id });
          const difference = effectiveAmount - Number(current[0]?.amount ?? 0);
          let proration: any = null;
          if (difference !== 0 && current[0]?.current_period_end) {
            const daysLeft = Math.max(0, Math.ceil((new Date(current[0].current_period_end).getTime() - Date.now()) / 86_400_000));
            const prorated = Math.round(Math.abs(difference) * Math.min(1, daysLeft / 30));
            if (prorated > 0) {
              const invoiceId = newId("inv");
              const number = "PRT-" + new Date().toISOString().slice(0, 7).replace("-", "") + "-" + invoiceId.slice(-6).toUpperCase();
              await db.query("INSERT INTO billing.invoices (id, organisation_id, subscription_id, amount, currency, status, provider, number) VALUES ($1,$2,$3,$4,$5,'open','mock',$6)",
                [invoiceId, principal.organisationId, (req.params as any).id, prorated, current[0].currency, number]);
              proration = { invoiceId, amount: prorated, direction: difference > 0 ? "charge" : "credit" };
            }
          }
          return { planCode: input.planCode, interval: input.interval, amount: effectiveAmount, grandfathered: input.grandfather, proration };
        },
      });

      app.get("/v1/billing/entitlements", {
        schema: { tags: ["billing"], summary: "Plan entitlements" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query<any>("SELECT plan_code, status, seats, trial_ends_at, cancel_at_period_end FROM billing.subscriptions WHERE organisation_id = $1 ORDER BY created_at DESC LIMIT 1", [principal.organisationId]);
          const plan = rows[0]?.plan_code ?? "starter";
          const map: any = { starter: { jobPosts: 3, seats: 2, analytics: false }, growth: { jobPosts: 20, seats: 10, analytics: true }, enterprise: { jobPosts: -1, seats: 100, analytics: true } };
          return { plan, entitlements: map[plan] ?? map.starter, subscription: rows[0] ?? null };
        },
      });

      app.get("/v1/billing/pricing-rules", {
        schema: { tags: ["pricing"], summary: "Pricing rules" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          const country = String((req.query as any).country ?? "NG").toUpperCase();
          return { rules: await db.query("SELECT * FROM billing.pricing_rules WHERE country = $1 ORDER BY code, version DESC", [country]) };
        },
      });

      app.post("/v1/billing/pricing-rules", {
        schema: { tags: ["pricing"], summary: "Create a draft pricing rule" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          const input = parse(z.object({
            country: z.string().length(2), code: z.string().min(2).max(40), name: z.string().min(2).max(120),
            currency: z.string().length(3), amount: z.number().int().positive(), unit: z.string().max(20).default("job"),
            segment: z.string().max(40).optional(), industry: z.string().max(60).optional(), category: z.string().max(60).optional(),
            priority: z.number().int().min(0).max(100).default(0), stackable: z.boolean().default(false),
            minAmount: z.number().int().positive().optional(), maxAmount: z.number().int().positive().optional(), pricingModel: z.enum(["fixed", "cpc", "cpa"]).default("fixed"),
          }), req.body);
          const maxVersion = await db.query<{ v: number }>("SELECT COALESCE(max(version),0)::int AS v FROM billing.pricing_rules WHERE country = $1 AND code = $2", [input.country.toUpperCase(), input.code]);
          const id = newId("prc");
          await db.query("INSERT INTO billing.pricing_rules (id, country, code, name, currency, amount, unit, segment, industry, category, priority, stackable, min_amount, max_amount, version, approval_status, active, pricing_model) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'pending',false,$16)",
            [id, input.country.toUpperCase(), input.code, input.name, input.currency.toUpperCase(), input.amount, input.unit, input.segment ?? null, input.industry ?? null, input.category ?? null, input.priority, input.stackable, input.minAmount ?? null, input.maxAmount ?? null, (maxVersion[0]?.v ?? 0) + 1, input.pricingModel]);
          await audit(db, SCHEMA, { actorId: principal.userId, tenantId: principal.tenantId, action: "pricing.rule_created", resourceType: "pricing_rule", resourceId: id, requestId: req.id });
          reply.code(201);
          return { id, approvalStatus: "pending" };
        },
      });

      app.post("/v1/billing/pricing-rules/:id/decision", {
        schema: { tags: ["pricing"], summary: "Approve or reject a pricing rule" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          const input = parse(z.object({ approved: z.boolean() }), req.body);
          await db.query("UPDATE billing.pricing_rules SET approval_status = $2, active = $2 = 'approved' WHERE id = $1", [(req.params as any).id, input.approved ? "approved" : "rejected"]);
          await audit(db, SCHEMA, { actorId: principal.userId, tenantId: principal.tenantId, action: "pricing.rule_decided", resourceType: "pricing_rule", resourceId: (req.params as any).id, requestId: req.id });
          return { approvalStatus: input.approved ? "approved" : "rejected" };
        },
      });

      app.get("/v1/billing/fx-rates", {
        schema: { tags: ["pricing"], summary: "FX rates" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.read");
          return { rates: await db.query("SELECT base, quote, rate, source, effective_at FROM billing.fx_rates ORDER BY effective_at DESC LIMIT 100") };
        },
      });

      app.post("/v1/billing/fx-rates", {
        schema: { tags: ["pricing"], summary: "Set an FX rate" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          const input = parse(z.object({ base: z.string().length(3), quote: z.string().length(3), rate: z.number().positive(), source: z.string().max(40).default("manual") }), req.body);
          const id = newId("fx");
          await db.query("INSERT INTO billing.fx_rates (id, base, quote, rate, source) VALUES ($1,$2,$3,$4,$5)", [id, input.base.toUpperCase(), input.quote.toUpperCase(), input.rate, input.source]);
          reply.code(201);
          return { id };
        },
      });

      app.post("/v1/billing/quote/advanced", {
        schema: { tags: ["pricing"], summary: "Quote with stacking, priority, rounding and caps" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({
            country: z.string().length(2), code: z.string().min(2), quantity: z.number().int().min(1).max(10000).default(1),
            segment: z.string().max(40).optional(), industry: z.string().max(60).optional(),
            promoCode: z.string().max(40).optional(), roundTo: z.number().int().min(1).max(1000).default(1),
            clicks: z.number().int().min(1).max(1000000).optional(), leads: z.number().int().min(1).max(1000000).optional(),
          }), req.body);
          const rows = await db.query<any>(
            "SELECT * FROM billing.pricing_rules WHERE country = $1 AND code = $2 AND active = true AND approval_status = 'approved' " +
              "AND effective_from <= current_date AND (effective_to IS NULL OR effective_to >= current_date) " +
              "AND (segment IS NULL OR segment = $3) AND (industry IS NULL OR industry = $4) " +
              "AND (volume_min IS NULL OR volume_min <= $5) AND (volume_max IS NULL OR volume_max >= $5) " +
              "ORDER BY priority DESC, version DESC LIMIT 1",
            [input.country.toUpperCase(), input.code, input.segment ?? null, input.industry ?? null, input.quantity],
          );
          const rule = rows[0];
          if (!rule) throw notFound("No pricing rule for that selection");
          const model = rule.pricing_model ?? "fixed";
          const units = model === "cpc" ? (input.clicks ?? input.quantity) : model === "cpa" ? (input.leads ?? input.quantity) : input.quantity;
          const base = Number(rule.amount) * units;
          const seasonal = await db.query<any>("SELECT multiplier FROM billing.pricing_seasonality WHERE country = $1 AND active = true AND starts_at <= current_date AND ends_at >= current_date AND (category IS NULL OR category = $2) ORDER BY priority DESC LIMIT 1", [input.country.toUpperCase(), rule.category ?? null]);
          const multiplier = Number(seasonal[0]?.multiplier ?? 1);
          let discountPercent = 0;
          if (input.promoCode) {
            const promo = await db.query<any>("SELECT discount_percent FROM billing.promotions WHERE upper(code) = upper($1) AND active = true AND (expires_at IS NULL OR expires_at > now())", [input.promoCode]);
            if (promo[0]) discountPercent = Number(promo[0].discount_percent);
          }
          const discounted = base * multiplier * (1 - discountPercent / 100);
          const capped = Math.min(rule.max_amount ?? Number.MAX_SAFE_INTEGER, Math.max(rule.min_amount ?? 0, discounted));
          const rounded = Math.round(capped / input.roundTo) * input.roundTo;
          const quoteId = newId("qte");
          const tax = Math.round(rounded * Number(rule.tax_rate ?? 0));
          await db.query("INSERT INTO billing.quotes (id, organisation_id, country, currency, line_items, subtotal, discount, tax, total, pricing_version, expires_at) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10, now() + interval '7 days')",
            [quoteId, principal.organisationId ?? null, input.country.toUpperCase(), rule.currency, JSON.stringify([{ code: rule.code, quantity: input.quantity, amount: rule.amount, priority: rule.priority }]), base, base - discounted, tax, rounded + tax, rule.version]);
          const quoteRow = await db.query<any>("SELECT expires_at FROM billing.quotes WHERE id = $1", [quoteId]);
          return { quoteId, expiresAt: quoteRow[0]?.expires_at, model, units, seasonalMultiplier: multiplier, rule: { code: rule.code, version: rule.version, priority: rule.priority, segment: rule.segment }, quantity: input.quantity, base, discountPercent, total: rounded, tax, currency: rule.currency, taxRate: rule.tax_rate };
        },
      });

      app.post("/v1/billing/pricing-rules/:id/rollback", {
        schema: { tags: ["pricing"], summary: "Roll a pricing rule back to its previous version" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          const rows = await db.query<any>("SELECT * FROM billing.pricing_rules WHERE id = $1", [(req.params as any).id]);
          const rule = rows[0];
          if (!rule) throw notFound("Rule not found");
          const previous = await db.query<any>("SELECT * FROM billing.pricing_rules WHERE country = $1 AND code = $2 AND version < $3 ORDER BY version DESC LIMIT 1", [rule.country, rule.code, rule.version]);
          if (!previous[0]) throw badRequest("No previous version to roll back to");
          const maxVersion = await db.query<{ v: number }>("SELECT max(version)::int AS v FROM billing.pricing_rules WHERE country = $1 AND code = $2", [rule.country, rule.code]);
          const id = newId("prc");
          const prev = previous[0];
          await db.query(
            "INSERT INTO billing.pricing_rules (id, country, code, name, currency, amount, unit, tax_rate, active, effective_from, effective_to, version, segment, industry, category, priority, stackable, min_amount, max_amount, approval_status) " +
              "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,'approved')",
            [id, prev.country, prev.code, prev.name, prev.currency, prev.amount, prev.unit, prev.tax_rate, true, prev.effective_from, prev.effective_to, (maxVersion[0]?.v ?? rule.version) + 1, prev.segment, prev.industry, prev.category, prev.priority, prev.stackable, prev.min_amount, prev.max_amount],
          );
          await audit(db, SCHEMA, { actorId: principal.userId, tenantId: principal.tenantId, action: "pricing.rule_rolled_back", resourceType: "pricing_rule", resourceId: id, requestId: req.id });
          return { id, version: (maxVersion[0]?.v ?? rule.version) + 1, rolledBackFrom: rule.version };
        },
      });

      app.get("/v1/billing/quotes/:id", {
        schema: { tags: ["billing"], summary: "Retrieve a stored quote and its expiry" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query<any>("SELECT * FROM billing.quotes WHERE id = $1", [(req.params as any).id]);
          const quote = rows[0];
          if (!quote) throw notFound("Quote not found");
          if (quote.organisation_id && principal.organisationId && quote.organisation_id !== principal.organisationId) throw forbidden("Not your quote");
          return { quote, expired: new Date(quote.expires_at).getTime() < Date.now() };
        },
      });

      app.get("/v1/billing/pricing-seasonality", {
        schema: { tags: ["pricing"], summary: "Seasonality multipliers" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          return { seasons: await db.query("SELECT * FROM billing.pricing_seasonality ORDER BY starts_at DESC") };
        },
      });

      app.post("/v1/billing/pricing-seasonality", {
        schema: { tags: ["pricing"], summary: "Add a seasonality multiplier" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          const input = parse(z.object({ country: z.string().length(2), category: z.string().max(60).optional(), startsAt: z.string(), endsAt: z.string(), multiplier: z.number().min(0.1).max(10), priority: z.number().int().min(0).max(100).default(0) }), req.body);
          const id = newId("sea");
          await db.query("INSERT INTO billing.pricing_seasonality (id, country, category, starts_at, ends_at, multiplier, priority) VALUES ($1,$2,$3,$4,$5,$6,$7)", [id, input.country.toUpperCase(), input.category ?? null, input.startsAt, input.endsAt, input.multiplier, input.priority]);
          reply.code(201);
          return { id };
        },
      });

      app.post("/v1/billing/usage-charges", {
        schema: { tags: ["billing"], summary: "Record an internal usage charge" },
        handler: async (req, reply) => {
          const secret = optionalEnv("EVENT_SIGNING_SECRET");
          if (!secret || req.headers["x-internal-secret"] !== secret) throw forbidden("Internal only");
          const input = parse(z.object({ organisationId: z.string(), description: z.string().max(200), amount: z.number().int().positive(), currency: z.string().length(3).default("NGN"), source: z.string().max(40).default("internal") }), req.body);
          const id = newId("chg");
          await db.query("INSERT INTO billing.usage_charges (id, organisation_id, description, amount, currency, source) VALUES ($1,$2,$3,$4,$5,$6)", [id, input.organisationId, input.description, input.amount, input.currency, input.source]);
          reply.code(201);
          return { id };
        },
      });

      app.get("/v1/billing/usage-charges", {
        schema: { tags: ["billing"], summary: "Usage-based charges" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.read");
          return { charges: await db.query("SELECT id, description, amount, currency, source, invoiced, created_at FROM billing.usage_charges WHERE organisation_id = $1 ORDER BY created_at DESC LIMIT 100", [principal.organisationId]) };
        },
      });

      app.get("/v1/billing/invoices", {
        schema: { tags: ["billing"], summary: "Organisation invoices" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.read");
          const rows = await db.query(
            "SELECT id, number, amount, currency, status, provider, provider_reference, paid_at, created_at, attempts, due_at FROM billing.invoices " +
              "WHERE organisation_id = $1 ORDER BY created_at DESC LIMIT 50", [principal.organisationId],
          );
          return { invoices: rows };
        },
      });

      const settleIntent = async (tx: any, intent: any, provider: string) => {
        await tx.query("UPDATE billing.payment_intents SET status = 'paid', paid_at = now(), provider = $2 WHERE id = $1", [intent.id, provider]);
        if (intent.invoice_id) {
          await tx.query(
            "UPDATE billing.invoices SET status = 'paid', provider = $2, provider_reference = $3, paid_at = now() WHERE id = $1",
            [intent.invoice_id, provider, intent.reference],
          );
        }
        await tx.query(
          "INSERT INTO billing.ledger (id, organisation_id, entry_type, amount, currency, reference, description) " +
            "VALUES ($1,$2,'payment',$3,$4,$5,$6)",
          [newId("led"), intent.organisation_id, intent.amount, intent.currency, intent.id, "Payment " + intent.reference],
        );
        await emitEvent(tx, SCHEMA, SCHEMA, {
          type: "payment.completed", aggregateType: "payment", aggregateId: intent.id,
          tenantId: null,
          payload: {
            paymentId: intent.id, invoiceId: intent.invoice_id, organisationId: intent.organisation_id,
            provider, reference: intent.reference, amount: intent.amount, currency: intent.currency,
          },
        });
      };

      app.post("/v1/billing/payments/intent", {
        schema: { tags: ["payments"], summary: "Create a payment intent and checkout session" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          if (!principal.organisationId) throw forbidden("An organisation is required");
          const input = parse(z.object({
            invoiceId: z.string().optional(),
            amount: z.number().int().positive().max(1_000_000_000).optional(),
            currency: z.string().length(3).optional(),
            provider: z.enum(["auto", "paystack", "flutterwave", "stripe", "paypal", "mock"]).default("auto"),
            description: z.string().max(200).optional(),
          }), req.body);

          let invoice: any = null;
          if (input.invoiceId) {
            const rows = await db.query<any>("SELECT * FROM billing.invoices WHERE id = $1", [input.invoiceId]);
            invoice = rows[0];
            if (!invoice) throw notFound("Invoice not found");
            if (invoice.organisation_id !== principal.organisationId) throw forbidden("Not your invoice");
            if (invoice.status === "paid") throw badRequest("Invoice already paid");
          }
          const amount = invoice?.amount ?? input.amount;
          const currency = (invoice?.currency ?? input.currency ?? "NGN").toUpperCase();
          if (!amount) throw badRequest("amount or invoiceId is required");

          const reference = newId("pay");
          const id = newId("pi");
          const { result: initialized, attemptErrors } = await initializeWithFailover(currency, input.provider, {
            amount, currency, reference, email: principal.email,
            description: input.description ?? "Dexxa Jobs OS invoice",
          });
          await db.query(
            "INSERT INTO billing.payment_intents (id, organisation_id, invoice_id, provider, amount, currency, reference, checkout_url, sandbox) " +
              "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
            [id, principal.organisationId, input.invoiceId ?? null, initialized.provider, amount, currency,
             reference, initialized.checkoutUrl, initialized.sandbox],
          );
          await audit(db, SCHEMA, {
            actorId: principal.userId, action: "payment.intent_created", resourceType: "payment", resourceId: id,
            requestId: req.id, metadata: { provider: initialized.provider, amount, currency, sandbox: initialized.sandbox },
          });
          reply.code(201);
          return { id, reference, provider: initialized.provider, checkoutUrl: initialized.checkoutUrl, sandbox: initialized.sandbox, amount, currency };
        },
      });

      app.get("/v1/billing/payments/:id", {
        schema: { tags: ["payments"], summary: "Payment intent status" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const { id } = req.params as { id: string };
          const rows = await db.query<any>("SELECT * FROM billing.payment_intents WHERE id = $1", [id]);
          if (!rows[0]) throw notFound("Payment not found");
          if (rows[0].organisation_id !== principal.organisationId) throw forbidden("Not your payment");
          return { payment: rows[0] };
        },
      });

      await app.register(async (scope) => {
        scope.addContentTypeParser("application/json", { parseAs: "string" }, (_req, body, done) => done(null, body));
        scope.post("/v1/billing/webhooks/:provider", {
          schema: { tags: ["payments"], summary: "Provider webhook with signature verification", security: [] },
          handler: async (req, reply) => {
            const { provider } = req.params as { provider: "paystack" | "flutterwave" | "stripe" | "paypal" | "mock" };
            const raw = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
            if (!(await verifyWebhook(provider, raw, req.headers as any))) {
              reply.code(401);
              return { code: "invalid_signature", detail: "Webhook signature verification failed" };
            }
            let event: any;
            try { event = JSON.parse(raw); } catch { throw badRequest("Malformed webhook payload"); }
            const type = String(event.type ?? event.event ?? "charge.success");
            const reference = event.data?.reference ?? event.data?.object?.client_reference_id ?? event.reference;
            const success = /success|completed|paid/i.test(type) && !/fail|cancel/i.test(type);
            const providerEventId = String(event.id ?? event.data?.id ?? reference + ":" + type);

            const inserted = await db.query<{ id: string }>(
              "INSERT INTO billing.payment_events (id, provider, provider_event_id, payment_id, event_type, signature_verified, payload) " +
                "VALUES ($1,$2,$3,NULL,$4,true,$5::jsonb) ON CONFLICT (provider, provider_event_id) DO NOTHING RETURNING id",
              [newId("pev"), provider, providerEventId, type, raw],
            );
            if (inserted.length === 0) { reply.code(200); return { duplicate: true }; }

            if (/dispute/i.test(type)) {
              const intentsForDispute = await db.query<any>("SELECT * FROM billing.payment_intents WHERE reference = $1", [reference]);
              const disputed = intentsForDispute[0];
              await db.query(
                "INSERT INTO billing.disputes (id, payment_id, organisation_id, provider, provider_dispute_id, amount, currency, reason, status) " +
                  "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'open') ON CONFLICT (provider, provider_dispute_id) DO NOTHING",
                [newId("dsp"), disputed?.id ?? null, disputed?.organisation_id ?? null, provider, providerEventId,
                 disputed?.amount ?? 0, disputed?.currency ?? "NGN", String(event.data?.reason ?? "provider_dispute")],
              );
              if (disputed) await db.query("UPDATE billing.payment_intents SET status = 'disputed' WHERE id = $1", [disputed.id]);
              reply.code(202);
              return { disputed: true };
            }

            const intents = await db.query<any>("SELECT * FROM billing.payment_intents WHERE reference = $1", [reference]);
            const intent = intents[0];
            if (!intent) { reply.code(202); return { ignored: "unknown reference" }; }

            await db.query("UPDATE billing.payment_events SET payment_id = $2 WHERE id = $1", [inserted[0]!.id, intent.id]);

            if (success) {
              await db.transaction(async (tx) => { await settleIntent(tx, intent, provider); });
              await db.query(
                "INSERT INTO billing.provider_health (provider, enabled, last_success_at, consecutive_failures) VALUES ($1,true,now(),0) " +
                  "ON CONFLICT (provider) DO UPDATE SET last_success_at = now(), consecutive_failures = 0",
                [provider],
              );
            } else {
              await db.transaction(async (tx) => {
                await tx.query("UPDATE billing.payment_intents SET status = 'failed' WHERE id = $1", [intent.id]);
                if (intent.invoice_id) {
                  await tx.query("UPDATE billing.invoices SET status = 'failed', attempts = attempts + 1 WHERE id = $1", [intent.invoice_id]);
                }
                await emitEvent(tx, SCHEMA, SCHEMA, {
                  type: "payment.failed", aggregateType: "payment", aggregateId: intent.id,
                  payload: { paymentId: intent.id, invoiceId: intent.invoice_id, provider, reference, organisationId: intent.organisation_id },
                });
              });
              await db.query(
                "INSERT INTO billing.provider_health (provider, enabled, last_failure_at, consecutive_failures) VALUES ($1,true,now(),1) " +
                  "ON CONFLICT (provider) DO UPDATE SET last_failure_at = now(), consecutive_failures = billing.provider_health.consecutive_failures + 1",
                [provider],
              );
            }
            reply.code(202);
            return { received: true, paymentId: intent.id };
          },
        });
      });

      const doRefund = async (intent: any, amount: number, reason: string | null, actorId: string, requestId: string) => {
        const processed = await db.query<{ total: number }>(
          "SELECT coalesce(sum(amount),0)::int AS total FROM billing.refunds WHERE payment_id = $1 AND status = 'processed'", [intent.id]);
        if ((processed[0]?.total ?? 0) + amount > intent.amount) throw badRequest("Refund exceeds the captured amount");
        const result = await refundPayment(intent.provider as any, intent.reference, amount);
        await db.transaction(async (tx) => {
          await tx.query(
            "INSERT INTO billing.refunds (id, payment_id, organisation_id, amount, currency, reason, status, provider_reference) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
            [newId("ref"), intent.id, intent.organisation_id, amount, intent.currency, reason, result.status, result.reference],
          );
          await tx.query(
            "INSERT INTO billing.credit_notes (id, invoice_id, organisation_id, amount, currency, reason) VALUES ($1,$2,$3,$4,$5,$6)",
            [newId("cn"), intent.invoice_id, intent.organisation_id, amount, intent.currency, reason],
          );
          await tx.query(
            "INSERT INTO billing.ledger (id, organisation_id, entry_type, amount, currency, reference, description) VALUES ($1,$2,'refund',$3,$4,$5,$6)",
            [newId("led"), intent.organisation_id, -amount, intent.currency, intent.id, "Refund " + (reason ?? "")],
          );
          if (intent.invoice_id) {
            const refunded = (processed[0]?.total ?? 0) + amount;
            await tx.query("UPDATE billing.invoices SET status = $2 WHERE id = $1", [intent.invoice_id, refunded >= intent.amount ? "refunded" : "partially_refunded"]);
          }
        });
        await audit(db, SCHEMA, {
          actorId, action: "payment.refunded", resourceType: "payment", resourceId: intent.id,
          requestId, metadata: { amount, sandbox: result.sandbox },
        });
        return { refunded: amount, currency: intent.currency, status: result.status, sandbox: result.sandbox };
      };

      app.post("/v1/billing/payments/:id/refund", {
        schema: { tags: ["payments"], summary: "Refund a payment (approval required above threshold)" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          const { id } = req.params as { id: string };
          const rows = await db.query<any>("SELECT * FROM billing.payment_intents WHERE id = $1", [id]);
          const intent = rows[0];
          if (!intent) throw notFound("Payment not found");
          if (intent.organisation_id !== principal.organisationId) throw forbidden("Not your payment");
          if (intent.status !== "paid") throw badRequest("Only paid payments can be refunded");
          const input = parse(z.object({ amount: z.number().int().positive().optional(), reason: z.string().max(300).optional() }), req.body);
          const amount = input.amount ?? intent.amount;
          const threshold = Number(optionalEnv("REFUND_APPROVAL_THRESHOLD") ?? 50000);
          const processedBefore = await db.query<{ total: number }>("SELECT coalesce(sum(amount),0)::int AS total FROM billing.refunds WHERE payment_id = $1 AND status = 'processed'", [id]);
          if ((processedBefore[0]?.total ?? 0) + amount > intent.amount) throw badRequest("Refund exceeds the captured amount");
          if (amount > threshold) {
            const approvalId = newId("apr");
            await db.query(
              "INSERT INTO billing.approval_requests (id, kind, subject_id, amount, currency, requested_by, metadata) VALUES ($1,'refund',$2,$3,$4,$5,$6::jsonb)",
              [approvalId, intent.id, amount, intent.currency, principal.userId, JSON.stringify({ reason: input.reason ?? null })],
            );
            await audit(db, SCHEMA, {
              actorId: principal.userId, action: "payment.refund_pending_approval", resourceType: "payment",
              resourceId: intent.id, requestId: req.id, metadata: { amount, approvalId },
            });
            reply.code(202);
            return { status: "pending_approval", approvalId, amount, currency: intent.currency, threshold };
          }
          const result = await doRefund(intent, amount, input.reason ?? null, principal.userId, req.id);
          reply.code(201);
          return result;
        },
      });

      app.get("/v1/billing/approvals", {
        schema: { tags: ["payments"], summary: "Pending financial approvals" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.read");
          const rows = await db.query(
            "SELECT id, kind, subject_id, amount, currency, status, requested_by, created_at FROM billing.approval_requests WHERE status = 'pending' ORDER BY created_at ASC LIMIT 100",
          );
          return { approvals: rows };
        },
      });

      app.post("/v1/billing/approvals/:id/decide", {
        schema: { tags: ["payments"], summary: "Approve or reject a pending refund" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          const { id } = req.params as { id: string };
          const input = parse(z.object({ approve: z.boolean() }), req.body);
          const rows = await db.query<any>("SELECT * FROM billing.approval_requests WHERE id = $1", [id]);
          const request = rows[0];
          if (!request) throw notFound("Approval request not found");
          if (request.status !== "pending") throw conflict("Already decided");
          let result: any = null;
          if (input.approve && request.kind === "refund") {
            const intents = await db.query<any>("SELECT * FROM billing.payment_intents WHERE id = $1", [request.subject_id]);
            if (!intents[0]) throw notFound("Payment not found");
            result = await doRefund(intents[0], request.amount, JSON.parse(JSON.stringify(request.metadata ?? {}))?.reason ?? null, principal.userId, req.id);
          }
          await db.query(
            "UPDATE billing.approval_requests SET status = $2, decided_by = $3, decided_at = now() WHERE id = $1",
            [id, input.approve ? "approved" : "rejected", principal.userId],
          );
          return { id, status: input.approve ? "approved" : "rejected", refund: result };
        },
      });

      app.post("/v1/billing/subscriptions/:id/renew", {
        schema: { tags: ["payments"], summary: "Renew a subscription and raise the next invoice" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          const { id } = req.params as { id: string };
          const rows = await db.query<any>("SELECT * FROM billing.subscriptions WHERE id = $1", [id]);
          const subscription = rows[0];
          if (!subscription) throw notFound("Subscription not found");
          if (subscription.organisation_id !== principal.organisationId) throw forbidden("Not your subscription");
          const q = await quote({ country: "NG", code: subscription.plan_code as any, quantity: 1 });
          const invoiceId = newId("inv");
          const number = "INV-" + new Date().toISOString().slice(0, 7).replace("-", "") + "-" + invoiceId.slice(-6).toUpperCase();
          await db.transaction(async (tx) => {
            await tx.query(
              "INSERT INTO billing.invoices (id, organisation_id, subscription_id, amount, currency, status, number, billing_email, due_at, tax_amount) " +
                "VALUES ($1,$2,$3,$4,$5,'open',$6,$7, now() + interval '14 days', $8)",
              [invoiceId, subscription.organisation_id, id, q.total, q.currency, number, principal.email, q.tax],
            );
            await tx.query(
              "UPDATE billing.subscriptions SET current_period_end = GREATEST(current_period_end, now()) + interval '1 month', status = 'active' WHERE id = $1", [id],
            );
            await emitEvent(tx, SCHEMA, SCHEMA, {
              type: "subscription.renewed", aggregateType: "subscription", aggregateId: id,
              payload: { subscriptionId: id, organisationId: subscription.organisation_id, invoiceId, amount: q.total, currency: q.currency },
            });
          });
          reply.code(201);
          return { invoiceId, number, amount: q.total, currency: q.currency, tax: q.tax };
        },
      });

      app.get("/v1/billing/reports/tax", {
        schema: { tags: ["payments"], summary: "Tax collected report" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.read");
          const q = req.query as { from?: string; to?: string };
          const rows = await db.query(
            "SELECT currency, count(*)::int AS invoices, sum(tax_amount)::int AS tax_collected, sum(amount)::int AS gross " +
              "FROM billing.invoices WHERE organisation_id = $1 AND paid_at IS NOT NULL " +
              "AND ($2::timestamptz IS NULL OR paid_at >= $2) AND ($3::timestamptz IS NULL OR paid_at <= $3) GROUP BY currency",
            [principal.organisationId, q.from ?? null, q.to ?? null],
          );
          return { report: rows, note: "Tax is captured at quotation time using versioned country rules." };
        },
      });

      app.post("/v1/billing/reconcile/bank", {
        schema: { tags: ["payments"], summary: "Match a bank statement against the ledger" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.read");
          const input = parse(z.object({
            transactions: z.array(z.object({ reference: z.string().max(120).optional(), amount: z.number().int().positive(), currency: z.string().length(3) })).min(1).max(500),
          }), req.body);
          const payments = await db.query<any>(
            "SELECT id, amount, currency, reference FROM billing.ledger WHERE organisation_id = $1 AND entry_type IN ('payment','credit')",
            [principal.organisationId],
          );
          const matched: any[] = [];
          const unmatched: any[] = [];
          const consumed = new Set<string>();
          for (const transaction of input.transactions) {
            const candidate = payments.find((payment) =>
              !consumed.has(payment.id) && payment.amount === transaction.amount && payment.currency === transaction.currency &&
              (!transaction.reference || String(payment.reference ?? "").includes(transaction.reference)));
            if (candidate) { consumed.add(candidate.id); matched.push({ transaction, ledgerId: candidate.id }); }
            else unmatched.push(transaction);
          }
          return { matched: matched.length, unmatched: unmatched.length, unmatchedTransactions: unmatched };
        },
      });

      app.get("/v1/billing/commissions", {
        schema: { tags: ["payments"], summary: "Commission and payout statements" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.read");
          const q = req.query as { from?: string; to?: string };
          const payouts = await db.query(
            "SELECT id, beneficiary, amount, currency, status, created_at, paid_at FROM billing.payouts " +
              "WHERE organisation_id = $1 AND ($2::timestamptz IS NULL OR created_at >= $2) AND ($3::timestamptz IS NULL OR created_at <= $3) " +
              "ORDER BY created_at DESC",
            [principal.organisationId, q.from ?? null, q.to ?? null],
          );
          const totals = await db.query(
            "SELECT currency, sum(amount)::int AS total, count(*)::int AS payouts FROM billing.payouts WHERE organisation_id = $1 AND status = 'paid' GROUP BY currency",
            [principal.organisationId],
          );
          return { payouts, totals };
        },
      });

      app.get("/v1/billing/invoices/:id/receipt", {
        schema: { tags: ["payments"], summary: "Invoice receipt" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.read");
          const { id } = req.params as { id: string };
          const rows = await db.query<any>("SELECT * FROM billing.invoices WHERE id = $1", [id]);
          const invoice = rows[0];
          if (!invoice) throw notFound("Invoice not found");
          if (invoice.organisation_id !== principal.organisationId) throw forbidden("Not your invoice");
          return {
            receipt: {
              number: invoice.number ?? "INV-" + id.slice(-6).toUpperCase(),
              invoiceId: id, status: invoice.status, amount: invoice.amount, currency: invoice.currency,
              provider: invoice.provider, reference: invoice.provider_reference, paidAt: invoice.paid_at,
              issuedAt: invoice.created_at, taxNote: "Tax is included as calculated at quotation time.",
            },
          };
        },
      });

      app.post("/v1/billing/payment-links", {
        schema: { tags: ["payments"], summary: "Create a shareable payment link" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          const input = parse(z.object({
            amount: z.number().int().positive().max(1_000_000_000),
            currency: z.string().length(3),
            description: z.string().max(200).optional(),
            expiresInHours: z.number().int().min(1).max(720).default(72),
          }), req.body);
          const token = randomToken(18);
          const id = newId("pl");
          await db.query(
            "INSERT INTO billing.payment_links (id, organisation_id, token, amount, currency, description, expires_at) " +
              "VALUES ($1,$2,$3,$4,$5,$6, now() + ($7 || ' hours')::interval)",
            [id, principal.organisationId, token, input.amount, input.currency.toUpperCase(), input.description ?? null, String(input.expiresInHours)],
          );
          reply.code(201);
          return { id, token, url: "/pay/" + token, amount: input.amount, currency: input.currency.toUpperCase() };
        },
      });

      app.get("/v1/billing/payment-links/:token", {
        schema: { tags: ["payments"], summary: "Public payment link details", security: [] },
        handler: async (req) => {
          const { token } = req.params as { token: string };
          const rows = await db.query<any>("SELECT id, amount, currency, description, status, expires_at FROM billing.payment_links WHERE token = $1", [token]);
          if (!rows[0]) throw notFound("Payment link not found");
          if (rows[0].expires_at && new Date(rows[0].expires_at).getTime() < Date.now()) throw badRequest("Payment link expired");
          return { link: rows[0] };
        },
      });

      app.post("/v1/billing/reconcile", {
        schema: { tags: ["payments"], summary: "Reconcile provider events against the ledger" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.read");
          const input = parse(z.object({ provider: z.enum(["paystack", "flutterwave", "stripe", "paypal", "mock"]) }), req.body);
          const events = await db.query<any>(
            "SELECT id, payment_id, event_type FROM billing.payment_events WHERE provider = $1 AND signature_verified = true ORDER BY created_at DESC LIMIT 500",
            [input.provider],
          );
          const ledger = await db.query<{ reference: string }>("SELECT reference FROM billing.ledger WHERE entry_type = 'payment'");
          const ledgerRefs = new Set(ledger.map((row) => row.reference));
          const unmatched = events.filter((event) => event.payment_id && !ledgerRefs.has(event.payment_id));
          return { provider: input.provider, events: events.length, ledgerEntries: ledger.length, matched: events.length - unmatched.length, unmatched };
        },
      });

      app.get("/v1/billing/admin/revenue", {
        schema: { tags: ["billing"], summary: "Platform revenue and subscription summary" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.read");
          const revenue = await db.query<any>(
            "SELECT currency, count(*)::int AS invoices, count(*) FILTER (WHERE status = 'paid')::int AS paid, " +
              "coalesce(sum(amount) FILTER (WHERE status = 'paid'), 0)::int AS collected, " +
              "coalesce(sum(amount) FILTER (WHERE status = 'open'), 0)::int AS outstanding " +
              "FROM billing.invoices GROUP BY currency ORDER BY collected DESC",
          );
          const subscriptions = await db.query<any>("SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'active')::int AS active FROM billing.subscriptions").catch(() => [{ total: 0, active: 0 }]);
          return { revenue, subscriptions: subscriptions[0] ?? { total: 0, active: 0 } };
        },
      });

      app.get("/v1/billing/reports/revenue", {
        schema: { tags: ["payments"], summary: "Revenue report from the immutable ledger" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.read");
          const q = req.query as { from?: string; to?: string };
          const rows = await db.query(
            "SELECT entry_type, currency, count(*)::int AS entries, sum(amount)::int AS total FROM billing.ledger " +
              "WHERE organisation_id = $1 AND ($2::timestamptz IS NULL OR created_at >= $2) AND ($3::timestamptz IS NULL OR created_at <= $3) " +
              "GROUP BY entry_type, currency ORDER BY entry_type",
            [principal.organisationId, q.from ?? null, q.to ?? null],
          );
          return { report: rows, from: q.from ?? null, to: q.to ?? null };
        },
      });

      app.post("/v1/billing/credits", {
        schema: { tags: ["payments"], summary: "Grant an account credit" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          const input = parse(z.object({ amount: z.number().int().positive(), currency: z.string().length(3), reason: z.string().min(3).max(200) }), req.body);
          const id = newId("led");
          await db.query(
            "INSERT INTO billing.ledger (id, organisation_id, entry_type, amount, currency, reference, description) VALUES ($1,$2,'credit',$3,$4,$5,$6)",
            [id, principal.organisationId, input.amount, input.currency.toUpperCase(), principal.userId, input.reason],
          );
          reply.code(201);
          return { ledgerEntryId: id, amount: input.amount, currency: input.currency.toUpperCase() };
        },
      });

      app.get("/v1/billing/ledger", {
        schema: { tags: ["payments"], summary: "Organisation ledger entries" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.read");
          const rows = await db.query(
            "SELECT id, entry_type, amount, currency, reference, description, created_at FROM billing.ledger WHERE organisation_id = $1 ORDER BY created_at DESC LIMIT 100",
            [principal.organisationId],
          );
          return { entries: rows };
        },
      });

      app.post("/v1/billing/payments/manual", {
        schema: { tags: ["payments"], summary: "Record an offline payment (bank transfer, mobile money)" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          const input = parse(z.object({
            invoiceId: z.string(),
            method: z.enum(["bank_transfer", "mobile_money", "cash", "cheque"]),
            reference: z.string().min(3).max(120),
            amount: z.number().int().positive().optional(),
          }), req.body);
          const rows = await db.query<any>("SELECT * FROM billing.invoices WHERE id = $1", [input.invoiceId]);
          const invoice = rows[0];
          if (!invoice) throw notFound("Invoice not found");
          if (invoice.organisation_id !== principal.organisationId) throw forbidden("Not your invoice");
          if (invoice.status === "paid") throw badRequest("Invoice already paid");
          const amount = input.amount ?? invoice.amount;
          const id = newId("pi");
          await db.transaction(async (tx) => {
            await tx.query(
              "INSERT INTO billing.payment_intents (id, organisation_id, invoice_id, provider, method, amount, currency, status, reference, sandbox, paid_at) " +
                "VALUES ($1,$2,$3,'manual',$4,$5,$6,'paid',$7,false, now())",
              [id, principal.organisationId, invoice.id, input.method, amount, invoice.currency, input.reference],
            );
            await tx.query("UPDATE billing.invoices SET status = 'paid', provider = 'manual', provider_reference = $2, paid_at = now() WHERE id = $1", [invoice.id, input.reference]);
            await tx.query(
              "INSERT INTO billing.ledger (id, organisation_id, entry_type, amount, currency, reference, description) VALUES ($1,$2,'payment',$3,$4,$5,$6)",
              [newId("led"), principal.organisationId, amount, invoice.currency, id, "Manual " + input.method],
            );
            await emitEvent(tx, SCHEMA, SCHEMA, {
              type: "payment.completed", aggregateType: "payment", aggregateId: id,
              payload: { paymentId: id, invoiceId: invoice.id, organisationId: principal.organisationId, provider: "manual", method: input.method, amount, currency: invoice.currency },
            });
          });
          await audit(db, SCHEMA, {
            actorId: principal.userId, action: "payment.manual_recorded", resourceType: "payment", resourceId: id,
            requestId: req.id, metadata: { method: input.method, amount },
          });
          reply.code(201);
          return { paymentId: id, status: "paid", amount, currency: invoice.currency };
        },
      });

      app.get("/v1/billing/profile", {
        schema: { tags: ["payments"], summary: "Organisation billing profile" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.read");
          const rows = await db.query("SELECT legal_name, email, address, tax_id, country FROM billing.billing_profiles WHERE organisation_id = $1", [principal.organisationId]);
          return { profile: rows[0] ?? null };
        },
      });

      app.put("/v1/billing/profile", {
        schema: { tags: ["payments"], summary: "Update billing address and tax identifier" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          const input = parse(z.object({
            legalName: z.string().max(200).optional(),
            email: z.string().email().max(254).optional(),
            address: z.string().max(500).optional(),
            taxId: z.string().max(60).optional(),
            country: z.string().length(2).optional(),
          }), req.body);
          await db.query(
            "INSERT INTO billing.billing_profiles (organisation_id, legal_name, email, address, tax_id, country) VALUES ($1,$2,$3,$4,$5,$6) " +
              "ON CONFLICT (organisation_id) DO UPDATE SET legal_name = COALESCE($2, billing_profiles.legal_name), email = COALESCE($3, billing_profiles.email), " +
              "address = COALESCE($4, billing_profiles.address), tax_id = COALESCE($5, billing_profiles.tax_id), country = COALESCE($6, billing_profiles.country), updated_at = now()",
            [principal.organisationId, input.legalName ?? null, input.email ?? null, input.address ?? null, input.taxId ?? null, input.country?.toUpperCase() ?? null],
          );
          return { ok: true };
        },
      });

      app.get("/v1/billing/disputes", {
        schema: { tags: ["payments"], summary: "Payment disputes and chargebacks" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.read");
          const rows = await db.query(
            "SELECT id, payment_id, provider, amount, currency, reason, status, created_at FROM billing.disputes WHERE organisation_id = $1 ORDER BY created_at DESC",
            [principal.organisationId],
          );
          return { disputes: rows };
        },
      });

      app.get("/v1/billing/providers/health", {
        schema: { tags: ["payments"], summary: "Provider configuration and circuit state" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.read");
          const rows = await db.query("SELECT provider, enabled, last_success_at, last_failure_at, consecutive_failures FROM billing.provider_health");
          const providers = (["paystack", "flutterwave", "stripe", "paypal", "mock"] as const).map((provider) => ({
            provider, configured: isConfigured(provider), health: rows.find((row: any) => row.provider === provider) ?? null,
          }));
          return { providers, routing: "requested → currency preference → configured providers → sandbox" };
        },
      });

      app.post("/v1/billing/invoices/:id/dunning", {
        schema: { tags: ["payments"], summary: "Schedule a dunning retry for a failed invoice" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          const { id } = req.params as { id: string };
          const rows = await db.query<any>("SELECT * FROM billing.invoices WHERE id = $1", [id]);
          const invoice = rows[0];
          if (!invoice) throw notFound("Invoice not found");
          if (invoice.organisation_id !== principal.organisationId) throw forbidden("Not your invoice");
          if (invoice.status === "paid") throw badRequest("Invoice already paid");
          const attempt = invoice.attempts + 1;
          const nextRetry = new Date(Date.now() + attempt * 3 * 24 * 3600 * 1000);
          await db.transaction(async (tx) => {
            if (invoice.subscription_id) await tx.query("UPDATE billing.subscriptions SET status = 'past_due', grace_ends_at = now() + interval '7 days' WHERE id = $1", [invoice.subscription_id]);
            await tx.query("UPDATE billing.invoices SET attempts = $2, next_retry_at = $3 WHERE id = $1", [id, attempt, nextRetry]);
            await tx.query(
              "INSERT INTO billing.dunning_events (id, invoice_id, attempt, channel, next_retry_at) VALUES ($1,$2,$3,'email',$4)",
              [newId("dn"), id, attempt, nextRetry],
            );
            await emitEvent(tx, SCHEMA, SCHEMA, {
              type: "payment.retry_scheduled", aggregateType: "invoice", aggregateId: id,
              payload: { invoiceId: id, attempt, nextRetryAt: nextRetry.toISOString(), organisationId: invoice.organisation_id },
            });
          });
          reply.code(201);
          return { invoiceId: id, attempt, nextRetryAt: nextRetry.toISOString() };
        },
      });

      app.get("/v1/billing/invoices-overdue", {
        schema: { tags: ["payments"], summary: "Overdue invoices" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.read");
          const rows = await db.query(
            "SELECT id, number, amount, currency, status, due_at, attempts, next_retry_at FROM billing.invoices " +
              "WHERE organisation_id = $1 AND status <> 'paid' AND due_at IS NOT NULL AND due_at < now() ORDER BY due_at ASC",
            [principal.organisationId],
          );
          return { invoices: rows };
        },
      });

      app.post("/v1/billing/payouts", {
        schema: { tags: ["payments"], summary: "Prepare a partner or ambassador payout" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          const input = parse(z.object({ beneficiary: z.string().min(2).max(160), amount: z.number().int().positive(), currency: z.string().length(3), note: z.string().max(300).optional() }), req.body);
          const id = newId("po");
          await db.query(
            "INSERT INTO billing.payouts (id, beneficiary, amount, currency, note, created_by, organisation_id) VALUES ($1,$2,$3,$4,$5,$6,$7)",
            [id, input.beneficiary, input.amount, input.currency.toUpperCase(), input.note ?? null, principal.userId, principal.organisationId],
          );
          reply.code(201);
          return { payoutId: id, status: "pending" };
        },
      });

      app.post("/v1/billing/payouts/:id/pay", {
        schema: { tags: ["payments"], summary: "Mark a payout as settled" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          const { id } = req.params as { id: string };
          const rows = await db.query<any>("SELECT * FROM billing.payouts WHERE id = $1", [id]);
          if (!rows[0]) throw notFound("Payout not found");
          if (rows[0].status === "paid") throw badRequest("Payout already settled");
          await db.transaction(async (tx) => {
            await tx.query("UPDATE billing.payouts SET status = 'paid', paid_at = now() WHERE id = $1", [id]);
            await tx.query(
              "INSERT INTO billing.ledger (id, organisation_id, entry_type, amount, currency, reference, description) VALUES ($1,$2,'partner_payout',$3,$4,$5,$6)",
              [newId("led"), principal.organisationId, -rows[0].amount, rows[0].currency, id, "Payout to " + rows[0].beneficiary],
            );
          });
          return { payoutId: id, status: "paid" };
        },
      });

      app.get("/v1/billing/reports/ar-aging", {
        schema: { tags: ["payments"], summary: "Accounts-receivable ageing" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.read");
          const rows = await db.query<any>(
            "SELECT id, number, amount, currency, due_at, status, " +
              "GREATEST(0, extract(day from now() - due_at))::int AS days_overdue FROM billing.invoices " +
              "WHERE organisation_id = $1 AND status <> 'paid' AND due_at IS NOT NULL ORDER BY due_at",
            [principal.organisationId],
          );
          const buckets = { current: 0, days_1_30: 0, days_31_60: 0, days_61_90: 0, over_90: 0 };
          for (const invoice of rows) {
            const days = invoice.days_overdue ?? 0;
            if (days <= 0) buckets.current += invoice.amount;
            else if (days <= 30) buckets.days_1_30 += invoice.amount;
            else if (days <= 60) buckets.days_31_60 += invoice.amount;
            else if (days <= 90) buckets.days_61_90 += invoice.amount;
            else buckets.over_90 += invoice.amount;
          }
          return { invoices: rows, buckets };
        },
      });
      app.post("/v1/billing/invoices/:id/retry", {
        schema: { tags: ["payments"], summary: "Retry collection for a failed invoice" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.write");
          const { id } = req.params as { id: string };
          const rows = await db.query<any>("SELECT * FROM billing.invoices WHERE id = $1", [id]);
          const invoice = rows[0];
          if (!invoice) throw notFound("Invoice not found");
          if (invoice.organisation_id !== principal.organisationId) throw forbidden("Not your invoice");
          if (invoice.status === "paid") throw badRequest("Invoice already paid");
          await db.query("UPDATE billing.invoices SET status = 'open', attempts = attempts + 1 WHERE id = $1", [id]);
          return { id, status: "open", attempts: invoice.attempts + 1, note: "Collection retried; a new payment intent is required." };
        },
      });
    },
  });
  const renewalTimer = setInterval(async () => {
    if (!backgroundWorkersEnabled()) return;
    try {
      const due = await db.query<any>(
        "SELECT * FROM billing.subscriptions WHERE status = 'active' AND current_period_end IS NOT NULL AND current_period_end < now() LIMIT 25",
      );
      for (const subscription of due) {
        const q = await quote({ country: "NG", code: subscription.plan_code as any, quantity: 1 });
        const invoiceId = newId("inv");
        const number = "INV-" + new Date().toISOString().slice(0, 7).replace("-", "") + "-" + invoiceId.slice(-6).toUpperCase();
        await db.transaction(async (tx) => {
          await tx.query(
            "INSERT INTO billing.invoices (id, organisation_id, subscription_id, amount, currency, status, number, due_at, tax_amount) " +
              "VALUES ($1,$2,$3,$4,$5,'open',$6, now() + interval '14 days', $7)",
            [invoiceId, subscription.organisation_id, subscription.id, q.total, q.currency, number, q.tax],
          );
          await tx.query("UPDATE billing.subscriptions SET current_period_end = now() + interval '1 month' WHERE id = $1", [subscription.id]);
          await emitEvent(tx, SCHEMA, SCHEMA, {
            type: "subscription.renewed", aggregateType: "subscription", aggregateId: subscription.id,
            payload: { subscriptionId: subscription.id, organisationId: subscription.organisation_id, invoiceId, amount: q.total, currency: q.currency, automatic: true },
          });
        });
        log.info({ subscriptionId: subscription.id, invoiceId }, "subscription auto-renewed");
      }
    } catch (err) {
      log.error({ err }, "renewal sweep failed");
    }
  }, 3_600_000);
  renewalTimer.unref();

  service.app.log.info("billing ready");
}

main().catch((err) => { log.error({ err }, "billing failed to start"); process.exit(1); });
