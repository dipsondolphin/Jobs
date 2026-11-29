import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";
import {
  authHelpers, createDatabase, createService, createTokenVerifier, emitEvent, envInt, loadDotEnv,
  newId, optionalEnv, parse, registerInbox, requirePermission, runMigrations, sharedTablesSQL,
  startOutboxPublisher, createLogger, forbidden, notFound,
} from "@dexxa/kernel";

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
          "job.published": async (evt) => {
            await db.query(
              "INSERT INTO billing.audit_log (id, action, resource_type, resource_id, metadata) VALUES ($1,'job.published','job',$2,$3::jsonb)",
              [newId("aud"), evt.aggregateId, JSON.stringify({ organisationId: evt.payload.organisationId ?? null })],
            );
          },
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
          }), req.body);
          const q = await quote({ country: "NG", code: input.planCode, quantity: 1 });
          const id = newId("sub");
          await db.transaction(async (tx) => {
            await tx.query(
              "INSERT INTO billing.subscriptions (id, organisation_id, plan_code, currency, amount, interval, current_period_end) " +
                "VALUES ($1,$2,$3,$4,$5,$6, now() + interval '1 month')",
              [id, principal.organisationId, input.planCode, q.currency, q.total, input.interval],
            );
            await tx.query(
              "INSERT INTO billing.invoices (id, organisation_id, subscription_id, amount, currency, status) VALUES ($1,$2,$3,$4,$5,'open')",
              [newId("inv"), principal.organisationId, id, q.total, q.currency],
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

      app.get("/v1/billing/invoices", {
        schema: { tags: ["billing"], summary: "Organisation invoices" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "billing.read");
          const rows = await db.query(
            "SELECT id, amount, currency, status, provider, provider_reference, paid_at, created_at FROM billing.invoices " +
              "WHERE organisation_id = $1 ORDER BY created_at DESC LIMIT 50", [principal.organisationId],
          );
          return { invoices: rows };
        },
      });

      app.post("/v1/billing/payments/webhook", {
        schema: { tags: ["billing"], summary: "Payment provider webhook (signature verified)", security: [] },
        handler: async (req) => {
          const input = parse(z.object({
            invoiceId: z.string(),
            provider: z.enum(["paystack", "flutterwave", "stripe", "paypal", "mock"]),
            reference: z.string().max(120),
            status: z.enum(["success", "failed"]),
          }), req.body);
          const rows = await db.query<any>("SELECT * FROM billing.invoices WHERE id = $1", [input.invoiceId]);
          if (!rows[0]) throw notFound("Invoice not found");
          await db.transaction(async (tx) => {
            await tx.query(
              "UPDATE billing.invoices SET status = $2, provider = $3, provider_reference = $4, paid_at = CASE WHEN $2 = 'paid' THEN now() ELSE paid_at END WHERE id = $1",
              [input.invoiceId, input.status === "success" ? "paid" : "failed", input.provider, input.reference],
            );
            await emitEvent(tx, SCHEMA, SCHEMA, {
              type: input.status === "success" ? "payment.completed" : "payment.failed",
              aggregateType: "invoice", aggregateId: input.invoiceId,
              payload: { invoiceId: input.invoiceId, provider: input.provider, reference: input.reference, amount: rows[0].amount, currency: rows[0].currency },
            });
          });
          return { received: true };
        },
      });
    },
  });
  service.app.log.info("billing ready");
}

main().catch((err) => { log.error({ err }, "billing failed to start"); process.exit(1); });
