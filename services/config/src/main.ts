import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";
import { backgroundWorkersEnabled } from "@dexxa/kernel";
import {
  audit, authHelpers, createDatabase, createService, createTokenVerifier, emitEvent, envInt,
  loadDotEnv, newId, notFound, optionalEnv, parse, registerInbox, requirePermission,
  runMigrations, sharedTablesSQL, startOutboxPublisher, createLogger, badRequest, forbidden, unprocessable,
} from "@dexxa/kernel";

loadDotEnv();
const log = createLogger("config");
const PORT = envInt("CONFIG_PORT", 4014);
const SCHEMA = "config";
const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "migrations");

interface SettingDefinition {
  key: string; group: string; type: "boolean" | "integer" | "string" | "enum";
  default: unknown; description: string; values?: string[]; min?: number; max?: number;
  scopes: Array<"global" | "country" | "tenant">;
}

const REGISTRY: SettingDefinition[] = [
  { key: "registration.enabled_kinds", group: "registration", type: "string", default: "candidate,student,employer,university", description: "Account kinds permitted to register", scopes: ["global"] },
  { key: "registration.require_email_verification", group: "registration", type: "boolean", default: true, description: "Require email verification before applying", scopes: ["global"] },
  { key: "jobs.max_active_per_organisation", group: "jobs", type: "integer", default: 50, min: 1, max: 1000, description: "Maximum simultaneously published vacancies per employer", scopes: ["global", "tenant"] },
  { key: "jobs.default_expiry_days", group: "jobs", type: "integer", default: 45, min: 1, max: 365, description: "Default vacancy lifetime in days", scopes: ["global", "country"] },
  { key: "jobs.require_approval", group: "jobs", type: "boolean", default: false, description: "Require owner approval before staff publish", scopes: ["global", "tenant"] },
  { key: "jobs.require_salary_range", group: "jobs", type: "boolean", default: false, description: "Reject postings without a published salary range", scopes: ["global", "country"] },
  { key: "jobs.require_verification_to_publish", group: "jobs", type: "boolean", default: false, description: "Only verified employers may publish", scopes: ["global"] },
  { key: "applications.max_active_per_candidate", group: "applications", type: "integer", default: 100, min: 1, max: 500, description: "Concurrent active applications per candidate", scopes: ["global"] },
  { key: "applications.allow_withdrawal", group: "applications", type: "boolean", default: true, description: "Candidates may withdraw applications", scopes: ["global"] },
  { key: "applications.consent_required", group: "applications", type: "boolean", default: true, description: "Explicit consent before an application is stored", scopes: ["global"] },
  { key: "notifications.digest_frequency", group: "notifications", type: "enum", default: "weekly", values: ["off", "daily", "weekly", "monthly"], description: "Default digest cadence", scopes: ["global", "tenant"] },
  { key: "notifications.quiet_hours_start", group: "notifications", type: "string", default: "22:00", description: "Quiet hours start (local time)", scopes: ["global", "tenant"] },
  { key: "notifications.quiet_hours_end", group: "notifications", type: "string", default: "07:00", description: "Quiet hours end (local time)", scopes: ["global", "tenant"] },
  { key: "security.session_minutes", group: "security", type: "integer", default: 15, min: 5, max: 240, description: "Access token lifetime in minutes", scopes: ["global"] },
  { key: "security.login_rate_limit", group: "security", type: "integer", default: 10, min: 1, max: 1000, description: "Login attempts per minute per client", scopes: ["global"] },
  { key: "security.mfa_required_for_admins", group: "security", type: "boolean", default: true, description: "MFA mandatory for administrative roles", scopes: ["global"] },
  { key: "search.results_per_page", group: "search", type: "integer", default: 20, min: 5, max: 100, description: "Default results per page", scopes: ["global"] },
  { key: "search.sponsored_enabled", group: "search", type: "boolean", default: true, description: "Allow sponsored results", scopes: ["global", "country"] },
  { key: "pricing.vat_ng", group: "pricing", type: "integer", default: 7500, min: 0, max: 10000, description: "Nigerian VAT in basis points", scopes: ["global", "country"] },
  { key: "pricing.currency_default", group: "pricing", type: "string", default: "NGN", description: "Default display currency", scopes: ["global", "country"] },
  { key: "referrals.signup_points", group: "referrals", type: "integer", default: 10, min: 0, max: 1000, description: "Points awarded for a verified signup", scopes: ["global"] },
  { key: "referrals.hire_points", group: "referrals", type: "integer", default: 100, min: 0, max: 10000, description: "Points awarded on a confirmed hire", scopes: ["global"] },
  { key: "reviews.minimum_sample", group: "reviews", type: "integer", default: 5, min: 3, max: 50, description: "Minimum reviews before publishing a rating", scopes: ["global"] },
  { key: "salaries.minimum_sample", group: "salaries", type: "integer", default: 5, min: 3, max: 50, description: "Minimum submissions before publishing a benchmark", scopes: ["global", "country"] },
  { key: "seo.index_jobs", group: "seo", type: "boolean", default: true, description: "Allow public job pages to be indexed", scopes: ["global"] },
  { key: "seo.sitemap_page_size", group: "seo", type: "integer", default: 5000, min: 100, max: 50000, description: "URLs per sitemap file", scopes: ["global"] },
  { key: "storage.max_upload_mb", group: "storage", type: "integer", default: 5, min: 1, max: 50, description: "Maximum candidate document size", scopes: ["global"] },
  { key: "storage.allowed_types", group: "storage", type: "string", default: "application/pdf,image/png,image/jpeg", description: "Permitted upload MIME types", scopes: ["global"] },
  { key: "maintenance.read_only", group: "maintenance", type: "boolean", default: false, description: "Reject write operations platform-wide", scopes: ["global"] },
  { key: "maintenance.message", group: "maintenance", type: "string", default: "", description: "Banner shown during maintenance", scopes: ["global"] },
  { key: "feature_flags.ai_enabled", group: "feature_flags", type: "boolean", default: false, description: "Enable the optional AI gateway", scopes: ["global", "tenant"] },
  { key: "feature_flags.advertising_enabled", group: "feature_flags", type: "boolean", default: false, description: "Enable advertising inventory", scopes: ["global"] },
  { key: "feature_flags.referrals_enabled", group: "feature_flags", type: "boolean", default: true, description: "Enable the referral programme", scopes: ["global"] },
  { key: "localisation.default_locale", group: "localisation", type: "string", default: "en", description: "Fallback language pack", scopes: ["global"] },
  { key: "localisation.default_country", group: "localisation", type: "string", default: "NG", description: "Default country for anonymous visitors", scopes: ["global"] },
  { key: "localisation.rtl_enabled", group: "localisation", type: "boolean", default: false, description: "Render right-to-left language packs", scopes: ["global"] },
  { key: "brand.primary_color", group: "branding", type: "string", default: "#6d28d9", description: "Primary brand colour (hex)", scopes: ["global", "tenant"] },
  { key: "brand.white_label_enabled", group: "branding", type: "boolean", default: false, description: "Allow tenant white-label branding", scopes: ["global", "tenant"] },
  { key: "brand.logo_url", group: "branding", type: "string", default: "", description: "Brand logo URL", scopes: ["global", "tenant"] },
  { key: "seo.default_title", group: "seo", type: "string", default: "Dexxa Jobs OS — jobs, talent and hiring", description: "Default document title", scopes: ["global", "country"] },
  { key: "seo.default_description", group: "seo", type: "string", default: "Find verified jobs, hire talent and grow your career across Africa and beyond.", description: "Default meta description", scopes: ["global", "country"] },
  { key: "seo.robots", group: "seo", type: "enum", default: "index", values: ["index", "noindex"], description: "Default robots directive", scopes: ["global"] },
  { key: "seo.sitemap_enabled", group: "seo", type: "boolean", default: true, description: "Publish the XML sitemap", scopes: ["global"] },
  { key: "analytics.cookie_consent_required", group: "analytics", type: "boolean", default: true, description: "Require cookie consent before analytics", scopes: ["global", "country"] },
  { key: "analytics.provider", group: "analytics", type: "enum", default: "internal", values: ["internal", "ga4", "plausible"], description: "Analytics provider", scopes: ["global"] },
  { key: "email.from_name", group: "email", type: "string", default: "Dexxa Jobs OS", description: "Default sender name", scopes: ["global"] },
  { key: "email.from_address", group: "email", type: "string", default: "jobs@dexxabyte.com", description: "Default sender address", scopes: ["global"] },
  { key: "email.marketing_enabled", group: "email", type: "boolean", default: false, description: "Enable marketing email (requires consent)", scopes: ["global"] },
  { key: "sms.provider", group: "sms", type: "enum", default: "mock", values: ["mock", "termii", "twilio"], description: "SMS provider", scopes: ["global"] },
  { key: "sms.sender_id", group: "sms", type: "string", default: "Dexxa", description: "SMS sender ID", scopes: ["global", "country"] },
  { key: "storage.max_upload_mb", group: "storage", type: "integer", default: 8, min: 1, max: 100, description: "Maximum upload size in MB", scopes: ["global", "tenant"] },
  { key: "storage.retention_days", group: "storage", type: "integer", default: 365, min: 30, max: 3650, description: "Document retention window", scopes: ["global", "tenant"] },
  { key: "storage.allowed_types", group: "storage", type: "string", default: "pdf,docx,txt,png,jpg", description: "Permitted upload extensions", scopes: ["global"] },
  { key: "payments.default_currency", group: "payments", type: "string", default: "NGN", description: "Default billing currency", scopes: ["global", "country"] },
  { key: "payments.providers", group: "payments", type: "string", default: "paystack,stripe", description: "Enabled payment providers", scopes: ["global"] },
  { key: "payments.refund_approval_threshold", group: "payments", type: "integer", default: 50000, min: 0, description: "Refunds above this require approval", scopes: ["global"] },
  { key: "payments.tax_inclusive", group: "payments", type: "boolean", default: false, description: "Prices include tax", scopes: ["global", "country"] },
  { key: "ai.enabled", group: "ai", type: "boolean", default: false, description: "Enable optional AI features", scopes: ["global"] },
  { key: "ai.translation_enabled", group: "ai", type: "boolean", default: false, description: "Enable translation features", scopes: ["global"] },
  { key: "security.session_minutes", group: "security", type: "integer", default: 30, min: 5, max: 720, description: "Access-token lifetime in minutes", scopes: ["global"] },
  { key: "security.password_min_length", group: "security", type: "integer", default: 12, min: 8, max: 128, description: "Minimum password length", scopes: ["global"] },
  { key: "security.mfa_required_roles", group: "security", type: "string", default: "super_admin,finance", description: "Roles that must enrol MFA", scopes: ["global"] },
  { key: "security.ip_allowlist_enabled", group: "security", type: "boolean", default: false, description: "Restrict admin access by IP", scopes: ["global"] },
  { key: "compliance.data_retention_days", group: "compliance", type: "integer", default: 730, min: 30, max: 3650, description: "Personal data retention window", scopes: ["global", "country"] },
  { key: "compliance.cookie_banner_enabled", group: "compliance", type: "boolean", default: true, description: "Show the cookie consent banner", scopes: ["global", "country"] },
  { key: "compliance.dpa_url", group: "compliance", type: "string", default: "/legal/dpa", description: "Data-processing agreement URL", scopes: ["global"] },
  { key: "legal.terms_version", group: "legal", type: "string", default: "2026-01", description: "Current terms version", scopes: ["global"] },
  { key: "legal.privacy_version", group: "legal", type: "string", default: "2026-01", description: "Current privacy version", scopes: ["global"] },
  { key: "localisation.default_locale", group: "localisation", type: "enum", default: "en", values: ["en", "fr", "ar", "pt", "sw"], description: "Default locale", scopes: ["global", "country"] },
  { key: "localisation.supported_locales", group: "localisation", type: "string", default: "en,fr,ar,pt,sw", description: "Enabled locales", scopes: ["global"] },
  { key: "integrations.linkedin_enabled", group: "integrations", type: "boolean", default: false, description: "Enable LinkedIn import", scopes: ["global"] },
  { key: "integrations.google_jobs_enabled", group: "integrations", type: "boolean", default: false, description: "Publish to Google Jobs", scopes: ["global"] },
  { key: "integrations.webhook_retries", group: "integrations", type: "integer", default: 3, min: 0, max: 10, description: "Outbound webhook retries", scopes: ["global"] },
  { key: "limits.api_rate_per_minute", group: "limits", type: "integer", default: 300, min: 10, max: 10000, description: "Gateway rate limit per minute", scopes: ["global", "tenant"] },
  { key: "limits.export_rows", group: "limits", type: "integer", default: 5000, min: 100, max: 100000, description: "Maximum rows per export", scopes: ["global"] },
  { key: "support.email", group: "support", type: "string", default: "support@dexxabyte.com", description: "Support email address", scopes: ["global"] },
  { key: "support.hours", group: "support", type: "string", default: "Mon–Fri 09:00–18:00 WAT", description: "Support hours", scopes: ["global"] },
  { key: "referrals.enabled", group: "referrals", type: "boolean", default: true, description: "Enable the referral programme", scopes: ["global"] },
  { key: "notifications.digest_default", group: "notifications", type: "enum", default: "weekly", values: ["off", "daily", "weekly"], description: "Default digest frequency", scopes: ["global"] },
  { key: "search.typo_tolerance", group: "search", type: "boolean", default: true, description: "Enable typo tolerance in search", scopes: ["global"] },
];

const byKey = new Map(REGISTRY.map((definition) => [definition.key, definition]));

function validateValue(definition: SettingDefinition, value: unknown): void {
  if (definition.type === "boolean" && typeof value !== "boolean") throw unprocessable("Expected a boolean for " + definition.key);
  if (definition.type === "integer") {
    if (typeof value !== "number" || !Number.isInteger(value)) throw unprocessable("Expected an integer for " + definition.key);
    if (definition.min !== undefined && value < definition.min) throw unprocessable(definition.key + " must be >= " + definition.min);
    if (definition.max !== undefined && value > definition.max) throw unprocessable(definition.key + " must be <= " + definition.max);
  }
  if (definition.type === "string" && typeof value !== "string") throw unprocessable("Expected a string for " + definition.key);
  if (definition.type === "enum") {
    if (typeof value !== "string" || !definition.values?.includes(value)) {
      throw unprocessable(definition.key + " must be one of: " + (definition.values ?? []).join(", "));
    }
  }
}

function hexToRgb(hex: string): [number, number, number] | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!match) return null;
  const value = match[1]!;
  return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
}

function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a); const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb); const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

const ThemeTokens = z.object({
  background: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  surface: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  textPrimary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  textSecondary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  primary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});

function validateTheme(tokens: z.infer<typeof ThemeTokens>): void {
  const primaryOnBackground = contrastRatio(tokens.primary, tokens.background);
  const textOnSurface = contrastRatio(tokens.textPrimary, tokens.surface);
  const secondaryOnSurface = contrastRatio(tokens.textSecondary, tokens.surface);
  if (textOnSurface < 4.5) throw unprocessable("textPrimary must reach 4.5:1 against surface (currently " + textOnSurface.toFixed(2) + ")");
  if (secondaryOnSurface < 4.5) throw unprocessable("textSecondary must reach 4.5:1 against surface (currently " + secondaryOnSurface.toFixed(2) + ")");
  if (primaryOnBackground < 3) throw unprocessable("primary must reach 3:1 against background for non-text UI");
}

async function main() {
  const db = await createDatabase({ service: SCHEMA, dataDir: path.resolve("var/data/config") });
  await runMigrations(db, migrationsDir, SCHEMA);
  await db.exec(sharedTablesSQL(SCHEMA));

  const issuer = optionalEnv("JWT_ISSUER") ?? "http://127.0.0.1:4001";
  const identityUrl = optionalEnv("IDENTITY_URL") ?? "http://127.0.0.1:4001";
  const busUrl = optionalEnv("BUS_URL") ?? "http://127.0.0.1:4011";
  const internalSecret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
  const verifier = createTokenVerifier({ issuer, jwksUrl: identityUrl + "/.well-known/jwks.json" });
  const publisher = startOutboxPublisher({ db, schema: SCHEMA, service: SCHEMA, busUrl, secret: internalSecret });

  const service = await createService({
    name: "config",
    version: "1.0.0",
    port: PORT,
    description: "Versioned, scoped platform configuration with validation and rollback.",
    checks: [{ name: "database", check: () => db.ping() }],
    onShutdown: async () => { publisher.stop(); await db.close(); },
    register: async (app) => {
      const helpers = authHelpers(verifier);

      registerInbox(app, { db, schema: SCHEMA, secret: internalSecret, service: SCHEMA, handlers: {} });

      app.post("/v1/ai/embed", {
        schema: { tags: ["ai"], summary: "Deterministic text embedding (mock)" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ input: z.string().min(1).max(4000) }), req.body);
          const vector = Array.from({ length: 32 }, (_, index) => {
            let hash = 0;
            for (let position = 0; position < input.input.length; position += 1) hash = (hash * 31 + input.input.charCodeAt(position) + index) % 100000;
            return Number(((hash % 2000) / 1000 - 1).toFixed(4));
          });
          return { dimensions: vector.length, vector, provider: "mock" };
        },
      });

      app.get("/v1/admin/ai/usage", {
        schema: { tags: ["ai"], summary: "Platform AI usage and cost" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "analytics.read");
          const totals = await db.query<any>("SELECT count(*)::int AS requests, coalesce(sum(tokens),0)::int AS tokens, coalesce(sum(cost_usd),0)::numeric AS cost FROM config.ai_requests");
          const byProvider = await db.query<any>("SELECT provider, count(*)::int AS requests, coalesce(sum(tokens),0)::int AS tokens, coalesce(sum(cost_usd),0)::numeric AS cost FROM config.ai_requests GROUP BY provider ORDER BY requests DESC");
          const byPrompt = await db.query<any>("SELECT prompt_key, count(*)::int AS requests, coalesce(sum(tokens),0)::int AS tokens, coalesce(sum(cost_usd),0)::numeric AS cost FROM config.ai_requests GROUP BY prompt_key ORDER BY requests DESC LIMIT 10");
          return { totals: totals[0] ?? { requests: 0, tokens: 0, cost: 0 }, byProvider, byPrompt };
        },
      });

      app.get("/v1/ai/prompts", {
        schema: { tags: ["ai"], summary: "Available AI prompts" },
        handler: async () => ({ prompts: await db.query("SELECT key, name, model FROM config.ai_prompts WHERE active = true ORDER BY name") }),
      });

      app.post("/v1/ai/complete", {
        schema: { tags: ["ai"], summary: "Run an AI prompt" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ key: z.string().min(2).max(60), input: z.string().min(2).max(8000) }), req.body);
          const BLOCKED = /(social security number|credit card number|password dump|child sexual|bomb making)/i;
          if (BLOCKED.test(input.input)) throw badRequest("Request blocked by safety policy");
          const rows = await db.query<any>("SELECT * FROM config.ai_prompts WHERE key = $1 AND active = true", [input.key]);
          if (!rows[0]) throw notFound("Prompt not found");
          const prompt = rows[0];
          let output = "";
          let provider = "mock";
          const apiKey = optionalEnv("OPENAI_API_KEY");
          if (apiKey) {
            const response = await fetch("https://api.openai.com/v1/chat/completions", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + apiKey }, body: JSON.stringify({ model: prompt.model, messages: [{ role: "system", content: prompt.system }, { role: "user", content: input.input }] }) }).catch(() => null);
            const data = await response?.json().catch(() => null);
            output = data?.choices?.[0]?.message?.content ?? "";
            if (output) provider = "openai";
          }
          if (!output) output = "Mock response for " + prompt.name + ": " + input.input.slice(0, 400);
          const tokens = Math.ceil((input.input.length + output.length) / 4);
          const cost = Number((tokens * 0.000002).toFixed(6));
          await db.query("INSERT INTO config.ai_requests (id, user_id, prompt_key, input, output, provider, tokens, cost_usd, moderated) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true)", [newId("air"), principal.userId, input.key, input.input, output, provider, tokens, cost]);
          return { output, provider, usage: { tokens, costUsd: cost }, moderated: true };
        },
      });

      app.get("/v1/ai/history", {
        schema: { tags: ["ai"], summary: "My AI usage" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          return { history: await db.query("SELECT prompt_key, input, output, provider, tokens, cost_usd, created_at FROM config.ai_requests WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20", [principal.userId]) };
        },
      });

      app.get("/v1/content/posts", {
        schema: { tags: ["content"], summary: "Published content", security: [] },
        handler: async () => ({ posts: await db.query("SELECT slug, title, excerpt, category, author, published_at FROM config.content_posts WHERE status = 'published' ORDER BY published_at DESC LIMIT 100") }),
      });

      app.get("/v1/content/posts/:slug", {
        schema: { tags: ["content"], summary: "Content detail", security: [] },
        handler: async (req) => {
          const rows = await db.query<any>("SELECT slug, title, excerpt, body, category, author, seo_title, seo_description, published_at FROM config.content_posts WHERE slug = $1 AND status = 'published'", [(req.params as any).slug]);
          if (!rows[0]) throw notFound("Post not found");
          return { post: rows[0] };
        },
      });

      app.get("/v1/admin/content/posts", {
        schema: { tags: ["content"], summary: "All content posts" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "settings.write");
          return { posts: await db.query("SELECT id, slug, title, status, category, published_at, created_at FROM config.content_posts ORDER BY created_at DESC") };
        },
      });

      app.post("/v1/admin/content/posts", {
        schema: { tags: ["content"], summary: "Create a content post" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "settings.write");
          const input = parse(z.object({ slug: z.string().min(2).max(120), title: z.string().min(2).max(160), excerpt: z.string().max(400).optional(), body: z.string().min(10).max(50000), category: z.string().max(60).optional(), author: z.string().max(120).optional(), seoTitle: z.string().max(160).optional(), seoDescription: z.string().max(300).optional(), publish: z.boolean().default(false) }), req.body);
          const id = newId("post");
          await db.query("INSERT INTO config.content_posts (id, slug, title, excerpt, body, category, author, status, approval_status, seo_title, seo_description, published_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
            [id, input.slug, input.title, input.excerpt ?? null, input.body, input.category ?? null, input.author ?? null, input.publish ? "published" : "draft", input.publish ? "approved" : "pending", input.seoTitle ?? null, input.seoDescription ?? null, input.publish ? new Date().toISOString() : null]);
          reply.code(201);
          return { id, status: input.publish ? "published" : "draft" };
        },
      });

      app.post("/v1/admin/content/posts/:id/publish", {
        schema: { tags: ["content"], summary: "Publish or unpublish a post" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "settings.write");
          const input = parse(z.object({ publish: z.boolean() }), req.body);
          await db.transaction(async (tx) => {
            await tx.query("UPDATE config.content_posts SET status = $2, version = version + 1, published_at = CASE WHEN $2 = 'published' THEN now() ELSE published_at END WHERE id = $1", [(req.params as any).id, input.publish ? "published" : "draft"]);
            const fresh = await tx.query<any>("SELECT * FROM config.content_posts WHERE id = $1", [(req.params as any).id]);
            if (fresh[0]) await tx.query("INSERT INTO config.content_post_versions (id, post_id, version, snapshot) VALUES ($1,$2,$3,$4::jsonb)", [newId("cpv"), fresh[0].id, fresh[0].version, JSON.stringify(fresh[0])]);
          });
          return { updated: true };
        },
      });

      app.post("/v1/admin/content/posts/:id/schedule", {
        schema: { tags: ["content"], summary: "Schedule a post" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "settings.write");
          const input = parse(z.object({ scheduledAt: z.string() }), req.body);
          await db.query("UPDATE config.content_posts SET scheduled_at = $2, status = 'scheduled' WHERE id = $1", [(req.params as any).id, input.scheduledAt]);
          return { scheduled: true };
        },
      });

      app.get("/v1/admin/content/posts/:id/versions", {
        schema: { tags: ["content"], summary: "Post versions" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "settings.write");
          return { versions: await db.query("SELECT version, created_at FROM config.content_post_versions WHERE post_id = $1 ORDER BY version DESC", [(req.params as any).id]) };
        },
      });

      app.post("/v1/admin/content/posts/:id/approve", {
        schema: { tags: ["content"], summary: "Approve and publish a post" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "settings.write");
          await db.query("UPDATE config.content_posts SET approval_status = 'approved', status = 'published', published_at = coalesce(published_at, now()) WHERE id = $1", [(req.params as any).id]);
          return { approved: true };
        },
      });

      app.get("/v1/admin/content/analytics", {
        schema: { tags: ["content"], summary: "Content analytics" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "settings.write");
          const rows = await db.query<any>("SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'published')::int AS published, count(*) FILTER (WHERE status = 'scheduled')::int AS scheduled, count(*) FILTER (WHERE status = 'draft')::int AS drafts, count(*) FILTER (WHERE approval_status = 'pending')::int AS pending_approval FROM config.content_posts");
          return rows[0] ?? {};
        },
      });

      app.get("/v1/admin/content/media", {
        schema: { tags: ["content"], summary: "Media library" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "settings.write");
          return { media: await db.query("SELECT id, url, name, kind, created_at FROM config.content_media ORDER BY created_at DESC LIMIT 100") };
        },
      });

      app.post("/v1/admin/content/media", {
        schema: { tags: ["content"], summary: "Register uploaded media" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "settings.write");
          const input = parse(z.object({ url: z.string().min(2).max(500), name: z.string().max(160).optional(), kind: z.string().max(20).default("image") }), req.body);
          const id = newId("med");
          await db.query("INSERT INTO config.content_media (id, url, name, kind) VALUES ($1,$2,$3,$4)", [id, input.url, input.name ?? null, input.kind]);
          reply.code(201);
          return { id };
        },
      });

      app.get("/v1/admin/automation/workflows", {
        schema: { tags: ["automation"], summary: "Automation workflows" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "settings.write");
          const workflows = await db.query<any>("SELECT id, name, trigger, conditions, actions, active, created_at FROM config.automation_workflows ORDER BY created_at DESC");
          const redact = (actions: any[]) => (actions ?? []).map((action) => ({ ...action, headers: Object.fromEntries(Object.entries(action.headers ?? {}).map(([key, value]) => [key, /secret|authorization|token/i.test(key) ? "***" : value])) }));
          return { workflows: workflows.map((workflow) => ({ ...workflow, actions: redact(workflow.actions) })) };
        },
      });

      app.post("/v1/admin/automation/workflows", {
        schema: { tags: ["automation"], summary: "Create an automation workflow" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "settings.write");
          const input = parse(z.object({ name: z.string().min(2).max(120), trigger: z.string().min(2).max(60), conditions: z.array(z.any()).max(20).default([]), actions: z.array(z.any()).max(20).default([]) }), req.body);
          const id = newId("wfl");
          await db.query("INSERT INTO config.automation_workflows (id, name, trigger, conditions, actions) VALUES ($1,$2,$3,$4::jsonb,$5::jsonb)", [id, input.name, input.trigger, JSON.stringify(input.conditions), JSON.stringify(input.actions)]);
          reply.code(201);
          return { id };
        },
      });

      app.get("/v1/admin/automation/runs", {
        schema: { tags: ["automation"], summary: "Automation runs" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "settings.write");
          return { runs: await db.query("SELECT id, workflow_id, trigger, status, error, created_at FROM config.automation_runs ORDER BY created_at DESC LIMIT 100") };
        },
      });

      app.post("/v1/automation/run", {
        schema: { tags: ["automation"], summary: "Simulate workflows for a trigger" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ trigger: z.string().min(2).max(60), payload: z.record(z.any()).default({}) }), req.body);
          const workflows = await db.query<any>("SELECT id, actions FROM config.automation_workflows WHERE trigger = $1 AND active = true", [input.trigger]);
          const notificationsUrl = optionalEnv("NOTIFICATIONS_URL") ?? "http://127.0.0.1:4009";
          const secret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
          let executed = 0;
          for (const workflow of workflows) {
            let status = "simulated";
            let error: string | null = null;
            for (const action of workflow.actions ?? []) {
              if (action?.type === "webhook" && action.url) {
                const headers: Record<string, string> = { "content-type": "application/json", ...(action.headers ?? {}) };
                if (action.internal === true) {
                  const internalSecret = optionalEnv("EVENT_SIGNING_SECRET");
                  if (!internalSecret) { error = "EVENT_SIGNING_SECRET is not configured"; status = "failed"; continue; }
                  headers["x-internal-secret"] = internalSecret;
                }
                const res = await fetch(String(action.url), { method: "POST", headers, body: JSON.stringify(action.body ?? input.payload) }).catch((failure: any) => { error = String(failure?.message ?? failure); return null; });
                if (res?.ok) { executed += 1; status = "executed"; } else if (res) { error = "HTTP " + res.status + " " + (await res.text().catch(() => "")).slice(0, 300); status = "failed"; }
                else if (status !== "failed") { status = "failed"; }
              }
              if (action?.type === "notify" && input.payload.userId) {
                const res = await fetch(notificationsUrl + "/v1/internal/notifications", { method: "POST", headers: { "content-type": "application/json", "x-internal-secret": secret }, body: JSON.stringify({ userId: String(input.payload.userId), title: String(action.title ?? "Automation"), body: String(action.body ?? "Workflow triggered") }) }).catch(() => null);
                if (res?.ok) { executed += 1; status = "executed"; }
              }
            }
            await db.query("INSERT INTO config.automation_runs (id, workflow_id, trigger, payload, status, error) VALUES ($1,$2,$3,$4::jsonb,$5,$6)", [newId("run"), workflow.id, input.trigger, JSON.stringify(input.payload), status, error]);
          }
          return { matched: workflows.length, executed, mode: "live" };
        },
      });

      app.get("/v1/settings/registry", {
        schema: { tags: ["settings"], summary: "Setting catalogue with types, bounds and scopes" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          return { registry: REGISTRY };
        },
      });

      app.get("/v1/settings", {
        schema: { tags: ["settings"], summary: "Effective settings after global → country → tenant layering" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const q = req.query as { country?: string; tenant?: string };
          const rows = await db.query<any>("SELECT key, scope, scope_value, value, version FROM config.settings");
          const values: Record<string, unknown> = {};
          const versions: Record<string, number> = {};
          const sources: Record<string, string> = {};
          for (const definition of REGISTRY) { values[definition.key] = definition.default; sources[definition.key] = "default"; }
          const layer = (scope: string, scopeValue: string) => {
            for (const row of rows.filter((candidate) => candidate.scope === scope && candidate.scope_value === scopeValue)) {
              values[row.key] = row.value;
              versions[row.key] = row.version;
              sources[row.key] = scope === "global" ? "global" : scope + ":" + scopeValue;
            }
          };
          layer("global", "");
          if (q.country) layer("country", q.country.toUpperCase());
          if (q.tenant) { layer("tenant", q.tenant); if (principal.tenantId) layer("tenant", principal.tenantId); }
          return { values, versions, sources, country: q.country ?? null, tenant: q.tenant ?? null };
        },
      });

      app.put("/v1/settings", {
        schema: { tags: ["settings"], summary: "Update a setting (validated, versioned, audited)" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          const input = parse(z.object({
            key: z.string().min(3).max(120),
            scope: z.enum(["global", "country", "tenant"]).default("global"),
            scopeValue: z.string().max(80).default(""),
            value: z.unknown(),
          }), req.body);
          const definition = byKey.get(input.key);
          if (!definition) throw notFound("Unknown setting: " + input.key);
          if (!definition.scopes.includes(input.scope)) throw unprocessable(input.key + " cannot be scoped to " + input.scope);
          if (input.scope !== "global" && !input.scopeValue) throw unprocessable("scopeValue is required for a " + input.scope + " setting");
          validateValue(definition, input.value);

          const sensitiveGroups = ["security", "compliance", "payments", "ai", "legal"];
          if (sensitiveGroups.includes(definition.group) && input.scope === "global") {
            const approvalId = newId("apr");
            await db.query(
              "INSERT INTO config.setting_approvals (id, key, scope, scope_value, value, requested_by) VALUES ($1,$2,$3,$4,$5::jsonb,$6)",
              [approvalId, input.key, input.scope, input.scopeValue, JSON.stringify(input.value), principal.userId],
            );
            await audit(db, SCHEMA, { actorId: principal.userId, action: "setting.approval_requested", resourceType: "setting", resourceId: input.key, requestId: req.id });
            return { pendingApproval: true, approvalId };
          }

          const existing = await db.query<any>(
            "SELECT id, version FROM config.settings WHERE key = $1 AND scope = $2 AND scope_value = $3",
            [input.key, input.scope, input.scopeValue],
          );
          const nextVersion = (existing[0]?.version ?? 0) + 1;
          await db.transaction(async (tx) => {
            await tx.query(
              "INSERT INTO config.settings (id, key, scope, scope_value, value, version, updated_by) " +
                "VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7) ON CONFLICT (key, scope, scope_value) " +
                "DO UPDATE SET value = $5::jsonb, version = $6, updated_by = $7, updated_at = now()",
              [newId("set"), input.key, input.scope, input.scopeValue, JSON.stringify(input.value), nextVersion, principal.userId],
            );
            await tx.query(
              "INSERT INTO config.setting_history (id, key, scope, scope_value, value, version, changed_by) " +
                "VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7)",
              [newId("hist"), input.key, input.scope, input.scopeValue, JSON.stringify(input.value), nextVersion, principal.userId],
            );
            await emitEvent(tx, SCHEMA, SCHEMA, {
              type: "setting.changed", aggregateType: "setting", aggregateId: input.key,
              tenantId: input.scope === "tenant" ? input.scopeValue : null,
              payload: { key: input.key, scope: input.scope, scopeValue: input.scopeValue, value: input.value, version: nextVersion, changedBy: principal.userId },
            });
          });
          await audit(db, SCHEMA, {
            actorId: principal.userId, actorType: "admin", action: "setting.updated", resourceType: "setting",
            resourceId: input.key, requestId: req.id, metadata: { scope: input.scope, version: nextVersion },
          });
          return { key: input.key, version: nextVersion, value: input.value };
        },
      });

      app.get("/v1/settings/themes", {
        schema: { tags: ["themes"], summary: "Theme for a scope (white-label / tenant branding)" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          const q = req.query as { scope?: string; scopeValue?: string };
          const scope = q.scope ?? "global";
          const scopeValue = q.scopeValue ?? "";
          const rows = await db.query<any>("SELECT id, name, tokens, version, active, updated_at FROM config.themes WHERE scope = $1 AND scope_value = $2", [scope, scopeValue]);
          return { theme: rows[0] ?? null };
        },
      });

      app.post("/v1/settings/themes", {
        schema: { tags: ["themes"], summary: "Create or update a validated theme" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          const input = parse(z.object({
            name: z.string().min(2).max(80),
            scope: z.enum(["global", "tenant"]).default("global"),
            scopeValue: z.string().max(80).default(""),
            tokens: ThemeTokens,
          }), req.body);
          validateTheme(input.tokens);
          const existing = await db.query<any>("SELECT id, version FROM config.themes WHERE scope = $1 AND scope_value = $2", [input.scope, input.scopeValue]);
          const version = (existing[0]?.version ?? 0) + 1;
          const id = existing[0]?.id ?? newId("thm");
          await db.transaction(async (tx) => {
            await tx.query(
              "INSERT INTO config.themes (id, name, scope, scope_value, tokens, version, created_by) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7) " +
                "ON CONFLICT (scope, scope_value) DO UPDATE SET name = $2, tokens = $5::jsonb, version = $6, updated_at = now()",
              [id, input.name, input.scope, input.scopeValue, JSON.stringify(input.tokens), version, principal.userId],
            );
            await tx.query(
              "INSERT INTO config.theme_versions (id, theme_id, version, tokens, changed_by) VALUES ($1,$2,$3,$4::jsonb,$5)",
              [newId("tv"), id, version, JSON.stringify(input.tokens), principal.userId],
            );
          });
          reply.code(existing[0] ? 200 : 201);
          return { id, version, contrast: { textOnSurface: Number(contrastRatio(input.tokens.textPrimary, input.tokens.surface).toFixed(2)), primaryOnBackground: Number(contrastRatio(input.tokens.primary, input.tokens.background).toFixed(2)) } };
        },
      });

      app.get("/v1/settings/themes/:id/versions", {
        schema: { tags: ["themes"], summary: "Theme version history" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          const { id } = req.params as { id: string };
          const rows = await db.query("SELECT version, tokens, changed_by, created_at FROM config.theme_versions WHERE theme_id = $1 ORDER BY version DESC", [id]);
          return { versions: rows };
        },
      });

      app.post("/v1/settings/themes/:id/rollback", {
        schema: { tags: ["themes"], summary: "Roll a theme back to a previous version" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          const { id } = req.params as { id: string };
          const input = parse(z.object({ version: z.number().int().positive() }), req.body);
          const rows = await db.query<any>("SELECT tokens FROM config.theme_versions WHERE theme_id = $1 AND version = $2", [id, input.version]);
          if (!rows[0]) throw notFound("Theme version not found");
          validateTheme(rows[0].tokens);
          const current = await db.query<any>("SELECT version FROM config.themes WHERE id = $1", [id]);
          if (!current[0]) throw notFound("Theme not found");
          const version = current[0].version + 1;
          await db.transaction(async (tx) => {
            await tx.query("UPDATE config.themes SET tokens = $2::jsonb, version = $3, updated_at = now() WHERE id = $1", [id, JSON.stringify(rows[0].tokens), version]);
            await tx.query(
              "INSERT INTO config.theme_versions (id, theme_id, version, tokens, changed_by) VALUES ($1,$2,$3,$4::jsonb,$5)",
              [newId("tv"), id, version, JSON.stringify(rows[0].tokens), principal.userId],
            );
          });
          return { id, version, restoredFrom: input.version };
        },
      });

      app.get("/v1/settings/search", {
        schema: { tags: ["settings"], summary: "Search the settings registry" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          const q = String((req.query as any).q ?? "").toLowerCase();
          const matches = REGISTRY.filter((item) => !q || item.key.toLowerCase().includes(q) || item.group.includes(q) || item.description.toLowerCase().includes(q));
          return { settings: matches.slice(0, 100) };
        },
      });

      app.get("/v1/settings/diff", {
        schema: { tags: ["settings"], summary: "Diff two versions of a setting" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          const q = req.query as { key?: string; from?: string; to?: string };
          if (!q.key) throw unprocessable("key is required");
          const from = Number(q.from ?? 1); const to = Number(q.to ?? from);
          const rows = await db.query<any>(
            "SELECT version, value, changed_at, changed_by FROM config.setting_history WHERE key = $1 AND version IN ($2,$3)",
            [q.key, from, to],
          );
          if (rows.length < 1) throw notFound("Version not found");
          const before = rows.find((row) => row.version === from) ?? null;
          const after = rows.find((row) => row.version === to) ?? null;
          const changed: string[] = [];
          if (before && after) {
            const left = before.value; const right = after.value;
            if (JSON.stringify(left) !== JSON.stringify(right)) {
              if (left && right && typeof left === "object" && typeof right === "object") {
                for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
                  if (JSON.stringify((left as any)[key]) !== JSON.stringify((right as any)[key])) changed.push(key);
                }
              } else {
                changed.push("value");
              }
            }
          }
          return { key: q.key, from: before, to: after, changed };
        },
      });

      app.get("/v1/settings/export", {
        schema: { tags: ["settings"], summary: "Export all settings" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          const rows = await db.query("SELECT key, scope, scope_value, value, version FROM config.settings ORDER BY key, scope");
          return { exportedAt: new Date().toISOString(), settings: rows };
        },
      });

      app.post("/v1/settings/import", {
        schema: { tags: ["settings"], summary: "Import settings (validated per key)" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          const input = parse(z.object({ settings: z.array(z.object({
            key: z.string(), scope: z.enum(["global", "country", "tenant"]).default("global"),
            scopeValue: z.string().default(""), value: z.unknown(),
          })).min(1).max(500) }), req.body);
          let applied = 0; const skipped: string[] = [];
          for (const item of input.settings) {
            const definition = byKey.get(item.key);
            if (!definition) { skipped.push(item.key); continue; }
            try { validateValue(definition, item.value); } catch { skipped.push(item.key); continue; }
            const existing = await db.query<any>("SELECT version FROM config.settings WHERE key = $1 AND scope = $2 AND scope_value = $3", [item.key, item.scope, item.scopeValue]);
            const version = (existing[0]?.version ?? 0) + 1;
            await db.query(
              "INSERT INTO config.settings (id, key, scope, scope_value, value, version, updated_by) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7) " +
                "ON CONFLICT (key, scope, scope_value) DO UPDATE SET value = $5::jsonb, version = $6, updated_by = $7, updated_at = now()",
              [newId("set"), item.key, item.scope, item.scopeValue, JSON.stringify(item.value), version, principal.userId],
            );
            await db.query(
              "INSERT INTO config.setting_history (id, key, scope, scope_value, value, version, changed_by) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7)",
              [newId("hist"), item.key, item.scope, item.scopeValue, JSON.stringify(item.value), version, principal.userId],
            );
            applied++;
          }
          return { applied, skipped };
        },
      });

      app.post("/v1/settings/schedule", {
        schema: { tags: ["settings"], summary: "Schedule a setting change for a future effective date" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          const input = parse(z.object({
            key: z.string(), scope: z.enum(["global", "country", "tenant"]).default("global"),
            scopeValue: z.string().default(""), value: z.unknown(), effectiveFrom: z.string().datetime(),
          }), req.body);
          const definition = byKey.get(input.key);
          if (!definition) throw notFound("Unknown setting");
          validateValue(definition, input.value);
          const id = newId("sch");
          await db.query(
            "INSERT INTO config.scheduled_settings (id, key, scope, scope_value, value, effective_from, created_by) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7)",
            [id, input.key, input.scope, input.scopeValue, JSON.stringify(input.value), input.effectiveFrom, principal.userId],
          );
          reply.code(201);
          return { id, effectiveFrom: input.effectiveFrom };
        },
      });

      app.get("/v1/settings/schedule", {
        schema: { tags: ["settings"], summary: "Pending scheduled setting changes" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          const rows = await db.query("SELECT id, key, scope, scope_value, value, effective_from, status FROM config.scheduled_settings ORDER BY effective_from");
          return { scheduled: rows };
        },
      });

      app.post("/v1/settings/schedule/run", {
        schema: { tags: ["settings"], summary: "Apply due scheduled setting changes" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          const due = await db.query<any>("SELECT * FROM config.scheduled_settings WHERE status = 'pending' AND effective_from <= now()");
          for (const item of due) {
            const existing = await db.query<any>("SELECT version FROM config.settings WHERE key = $1 AND scope = $2 AND scope_value = $3", [item.key, item.scope, item.scope_value]);
            const version = (existing[0]?.version ?? 0) + 1;
            await db.query(
              "INSERT INTO config.settings (id, key, scope, scope_value, value, version, updated_by) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7) " +
                "ON CONFLICT (key, scope, scope_value) DO UPDATE SET value = $5::jsonb, version = $6, updated_at = now()",
              [newId("set"), item.key, item.scope, item.scope_value, JSON.stringify(item.value), version, item.created_by],
            );
            await db.query(
              "INSERT INTO config.setting_history (id, key, scope, scope_value, value, version, changed_by) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7)",
              [newId("hist"), item.key, item.scope, item.scope_value, JSON.stringify(item.value), version, item.created_by],
            );
            await db.query("UPDATE config.scheduled_settings SET status = 'applied', applied_at = now() WHERE id = $1", [item.id]);
          }
          return { applied: due.length };
        },
      });

      app.get("/v1/settings/approvals", {
        schema: { tags: ["settings"], summary: "Pending setting approvals" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          const rows = await db.query("SELECT id, key, scope, scope_value, value, requested_by, created_at FROM config.setting_approvals WHERE status = 'pending' ORDER BY created_at");
          return { approvals: rows };
        },
      });

      app.post("/v1/settings/approvals/:id/decide", {
        schema: { tags: ["settings"], summary: "Approve or reject a sensitive setting change" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          const { id } = req.params as { id: string };
          const input = parse(z.object({ approve: z.boolean() }), req.body);
          const rows = await db.query<any>("SELECT * FROM config.setting_approvals WHERE id = $1", [id]);
          const request = rows[0];
          if (!request) throw notFound("Approval not found");
          if (request.status !== "pending") throw unprocessable("Already decided");
          if (input.approve) {
            const definition = byKey.get(request.key);
            if (!definition) throw notFound("Unknown setting");
            validateValue(definition, request.value);
            const existing = await db.query<any>("SELECT version FROM config.settings WHERE key = $1 AND scope = $2 AND scope_value = $3", [request.key, request.scope, request.scope_value]);
            const version = (existing[0]?.version ?? 0) + 1;
            await db.query(
              "INSERT INTO config.settings (id, key, scope, scope_value, value, version, updated_by) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7) " +
                "ON CONFLICT (key, scope, scope_value) DO UPDATE SET value = $5::jsonb, version = $6, updated_by = $7, updated_at = now()",
              [newId("set"), request.key, request.scope, request.scope_value, JSON.stringify(request.value), version, principal.userId],
            );
            await db.query(
              "INSERT INTO config.setting_history (id, key, scope, scope_value, value, version, changed_by) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7)",
              [newId("hist"), request.key, request.scope, request.scope_value, JSON.stringify(request.value), version, principal.userId],
            );
          }
          await db.query("UPDATE config.setting_approvals SET status = $2, decided_by = $3, decided_at = now() WHERE id = $1", [id, input.approve ? "approved" : "rejected", principal.userId]);
          return { id, status: input.approve ? "approved" : "rejected" };
        },
      });

      app.get("/v1/internal/settings", {
        schema: { tags: ["settings"], summary: "Resolved settings for trusted services", security: [] },
        handler: async (req, reply) => {
          const secret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
          if (req.headers["x-internal-secret"] !== secret) {
            reply.code(401);
            return { code: "invalid_internal_secret" };
          }
          const q = req.query as { country?: string; tenant?: string };
          const rows = await db.query<any>("SELECT key, scope, scope_value, value FROM config.settings");
          const values: Record<string, unknown> = {};
          for (const definition of REGISTRY) values[definition.key] = definition.default;
          const layer = (scope: string, scopeValue: string) => {
            for (const row of rows.filter((candidate) => candidate.scope === scope && candidate.scope_value === scopeValue)) values[row.key] = row.value;
          };
          layer("global", "");
          if (q.country) layer("country", q.country.toUpperCase());
          if (q.tenant) layer("tenant", q.tenant);
          return { values, country: q.country ?? null, tenant: q.tenant ?? null };
        },
      });

      app.get("/v1/admin/db/stats", {
        schema: { tags: ["admin"], summary: "Database activity, locks, sizes and index usage" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          try {
            const [activity, locks, sizes, indexes, vacuum] = await Promise.all([
              db.query("SELECT pid, now() - query_start AS duration, state, left(query, 160) AS query FROM pg_stat_activity " +
                "WHERE datname = current_database() AND state <> 'idle' AND now() - query_start > interval '1 second' ORDER BY duration DESC LIMIT 25").catch(() => []),
              db.query("SELECT count(*)::int AS waiting FROM pg_locks WHERE NOT granted").catch(() => []),
              db.query("SELECT schemaname, relname, pg_size_pretty(pg_total_relation_size(relid)) AS total FROM pg_catalog.pg_statio_user_tables ORDER BY pg_total_relation_size(relid) DESC LIMIT 15").catch(() => []),
              db.query("SELECT schemaname, relname, indexrelname, idx_scan FROM pg_stat_user_indexes ORDER BY idx_scan ASC LIMIT 15").catch(() => []),
              db.query("SELECT schemaname, relname, n_dead_tup, last_vacuum, last_autovacuum FROM pg_stat_user_tables ORDER BY n_dead_tup DESC LIMIT 15").catch(() => []),
            ]);
            return { available: true, slowQueries: activity, locksWaiting: locks[0]?.waiting ?? 0, largestTables: sizes, leastUsedIndexes: indexes, deadTuples: vacuum };
          } catch (error) {
            return { available: false, note: "pg_stat views are unavailable on this database engine", error: (error as Error).message };
          }
        },
      });

      app.get("/v1/settings/history", {
        schema: { tags: ["settings"], summary: "Version history for a setting" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          const key = String((req.query as any).key ?? "");
          if (!key) throw unprocessable("key is required");
          const rows = await db.query(
            "SELECT key, scope, scope_value, value, version, changed_by, changed_at FROM config.setting_history WHERE key = $1 ORDER BY version DESC LIMIT 50",
            [key],
          );
          return { history: rows };
        },
      });

      app.post("/v1/settings/rollback", {
        schema: { tags: ["settings"], summary: "Roll a setting back to a previous version" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          const input = parse(z.object({
            key: z.string().min(3), scope: z.enum(["global", "country", "tenant"]).default("global"),
            scopeValue: z.string().max(80).default(""), version: z.number().int().positive(),
          }), req.body);
          const rows = await db.query<any>(
            "SELECT value FROM config.setting_history WHERE key = $1 AND scope = $2 AND scope_value = $3 AND version = $4",
            [input.key, input.scope, input.scopeValue, input.version],
          );
          if (!rows[0]) throw notFound("Version not found");
          const definition = byKey.get(input.key);
          if (definition) validateValue(definition, rows[0].value);
          const current = await db.query<any>(
            "SELECT version FROM config.settings WHERE key = $1 AND scope = $2 AND scope_value = $3",
            [input.key, input.scope, input.scopeValue],
          );
          const nextVersion = (current[0]?.version ?? 0) + 1;
          await db.transaction(async (tx) => {
            await tx.query(
              "INSERT INTO config.settings (id, key, scope, scope_value, value, version, updated_by) " +
                "VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7) ON CONFLICT (key, scope, scope_value) " +
                "DO UPDATE SET value = $5::jsonb, version = $6, updated_by = $7, updated_at = now()",
              [newId("set"), input.key, input.scope, input.scopeValue, JSON.stringify(rows[0].value), nextVersion, principal.userId],
            );
            await tx.query(
              "INSERT INTO config.setting_history (id, key, scope, scope_value, value, version, changed_by) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7)",
              [newId("hist"), input.key, input.scope, input.scopeValue, JSON.stringify(rows[0].value), nextVersion, principal.userId],
            );
          });
          await audit(db, SCHEMA, {
            actorId: principal.userId, actorType: "admin", action: "setting.rolled_back", resourceType: "setting",
            resourceId: input.key, requestId: req.id, metadata: { restoredVersion: input.version, newVersion: nextVersion },
          });
          return { key: input.key, version: nextVersion, restoredFrom: input.version };
        },
      });
    },
  });
  service.app.log.info("config ready");

  const contentPublishTimer = setInterval(async () => {
    if (!backgroundWorkersEnabled()) return;
    try {
      await db.query("UPDATE config.content_posts SET status = 'published', published_at = now(), version = version + 1 WHERE status = 'scheduled' AND scheduled_at <= now()");
    } catch (err) { service.app.log.error({ err }, "scheduled content publish failed"); }
  }, 15_000);
  contentPublishTimer.unref();
}

main().catch((err) => { log.error({ err }, "config failed to start"); process.exit(1); });
