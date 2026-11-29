import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";
import {
  audit, authHelpers, createDatabase, createService, createTokenVerifier, emitEvent, envInt,
  loadDotEnv, newId, notFound, optionalEnv, parse, registerInbox, requirePermission,
  runMigrations, sharedTablesSQL, startOutboxPublisher, createLogger, forbidden, unprocessable,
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
}

main().catch((err) => { log.error({ err }, "config failed to start"); process.exit(1); });
