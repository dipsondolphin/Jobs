import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";
import {
  authHelpers, createDatabase, createService, createTokenVerifier, emitEvent, envInt, loadDotEnv,
  newId, optionalEnv, parse, registerInbox, requirePermission, runMigrations, sharedTablesSQL,
  startOutboxPublisher, createLogger, forbidden, notFound, audit, randomToken, badRequest,
} from "@dexxa/kernel";
import { initializePayment, refundPayment, resolveProvider, verifyWebhook } from "./providers.ts";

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
            const invoiceId = newId("inv");
            const number = "INV-" + new Date().toISOString().slice(0, 7).replace("-", "") + "-" + invoiceId.slice(-6).toUpperCase();
            await tx.query(
              "INSERT INTO billing.invoices (id, organisation_id, subscription_id, amount, currency, status, number, billing_email, due_at) " +
                "VALUES ($1,$2,$3,$4,$5,'open',$6,$7, now() + interval '14 days')",
              [invoiceId, principal.organisationId, id, q.total, q.currency, number, principal.email],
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

          const provider = resolveProvider(currency, input.provider);
          const reference = newId("pay");
          const id = newId("pi");
          const initialized = await initializePayment(provider, {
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
            if (!verifyWebhook(provider, raw, req.headers as any)) {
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

      app.post("/v1/billing/payments/:id/refund", {
        schema: { tags: ["payments"], summary: "Refund a payment (full or partial)" },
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
          const processed = await db.query<{ total: number }>("SELECT coalesce(sum(amount),0)::int AS total FROM billing.refunds WHERE payment_id = $1 AND status = 'processed'", [id]);
          if ((processed[0]?.total ?? 0) + amount > intent.amount) throw badRequest("Refund exceeds the captured amount");
          const result = await refundPayment(intent.provider as any, intent.reference, amount);
          await db.transaction(async (tx) => {
            await tx.query(
              "INSERT INTO billing.refunds (id, payment_id, organisation_id, amount, currency, reason, status, provider_reference) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
              [newId("ref"), id, intent.organisation_id, amount, intent.currency, input.reason ?? null, result.status, result.reference],
            );
            await tx.query(
              "INSERT INTO billing.credit_notes (id, invoice_id, organisation_id, amount, currency, reason) VALUES ($1,$2,$3,$4,$5,$6)",
              [newId("cn"), intent.invoice_id, intent.organisation_id, amount, intent.currency, input.reason ?? null],
            );
            await tx.query(
              "INSERT INTO billing.ledger (id, organisation_id, entry_type, amount, currency, reference, description) VALUES ($1,$2,'refund',$3,$4,$5,$6)",
              [newId("led"), intent.organisation_id, -amount, intent.currency, id, "Refund " + (input.reason ?? "")],
            );
            if (intent.invoice_id) {
              const refunded = (processed[0]?.total ?? 0) + amount;
              await tx.query(
                "UPDATE billing.invoices SET status = $2 WHERE id = $1",
                [intent.invoice_id, refunded >= intent.amount ? "refunded" : "partially_refunded"],
              );
            }
          });
          await audit(db, SCHEMA, {
            actorId: principal.userId, action: "payment.refunded", resourceType: "payment", resourceId: id,
            requestId: req.id, metadata: { amount, sandbox: result.sandbox },
          });
          reply.code(201);
          return { refunded: amount, currency: intent.currency, status: result.status, sandbox: result.sandbox };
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
  service.app.log.info("billing ready");
}

main().catch((err) => { log.error({ err }, "billing failed to start"); process.exit(1); });
