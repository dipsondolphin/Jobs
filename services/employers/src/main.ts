import { resolveTxt } from "node:dns/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";
import {
  audit, authHelpers, clientIp, conflict, createDatabase, createService, createTokenVerifier,
  emitEvent, envInt, forbidden, loadDotEnv, newId, notFound, optionalEnv, parse, randomToken,
  registerInbox, requirePermission, runMigrations, shortCode, sharedTablesSQL, slugify,
  startOutboxPublisher, createLogger,
} from "@dexxa/kernel";

loadDotEnv();
const log = createLogger("employers");
const PORT = envInt("EMPLOYERS_PORT", 4002);
const SCHEMA = "employers";
const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "migrations");

const DEFAULT_BENEFITS = ["health_insurance", "paid_leave", "pension"];

const CreateOrgInput = z.object({
  name: z.string().trim().min(2).max(160),
  type: z.enum(["individual", "microbusiness", "sme", "enterprise", "multinational", "recruitment_agency", "government", "ngo", "training_institution"]),
  industry: z.string().max(80).optional(),
  sizeBand: z.enum(["1-10", "11-50", "51-200", "201-1000", "1001-5000", "5000+"]).optional(),
  country: z.string().length(2).default("NG"),
  city: z.string().max(120).optional(),
  website: z.string().url().max(300).optional(),
  description: z.string().max(5000).optional(),
  mission: z.string().max(1000).optional(),
});

const UpdateOrgInput = CreateOrgInput.partial().extend({
  logoUrl: z.union([z.string().url(), z.string().startsWith("/api/media/")]).optional(),
  coverImageUrl: z.union([z.string().url(), z.string().startsWith("/api/media/")]).optional(),
  locations: z.array(z.object({ label: z.string().max(120), city: z.string().max(120), country: z.string().max(2), isHq: z.boolean().optional() })).max(50).optional(),
  legalEntities: z.array(z.object({ name: z.string().max(160), registrationNumber: z.string().max(80).optional(), country: z.string().max(2).optional() })).max(20).optional(),
  costCentres: z.array(z.object({ name: z.string().max(120), code: z.string().max(40).optional() })).max(50).optional(),
  history: z.string().max(10000).optional(),
  leadership: z.array(z.object({ name: z.string().max(120), role: z.string().max(120), bio: z.string().max(1000).optional() })).max(20).optional(),
  photos: z.array(z.object({ url: z.string().url().max(500), caption: z.string().max(200).optional() })).max(24).optional(),
  videos: z.array(z.object({ url: z.string().url().max(500), title: z.string().max(160).optional() })).max(12).optional(),
  testimonials: z.array(z.object({ quote: z.string().max(1000), name: z.string().max(120), role: z.string().max(120).optional() })).max(20).optional(),
  diversity: z.string().max(5000).optional(),
  accessibility: z.string().max(5000).optional(),
  sustainability: z.string().max(5000).optional(),
  announcements: z.array(z.object({ title: z.string().max(160), body: z.string().max(2000), date: z.string().max(40).optional() })).max(20).optional(),
  salaryInfo: z.string().max(5000).optional(),
  interviewInsights: z.string().max(5000).optional(),
  culture: z.string().max(5000).optional(),
  benefits: z.array(z.string().max(80)).max(30).optional(),
});

const VerificationInput = z.object({
  method: z.enum(["business_registration", "corporate_email", "domain", "identity", "manual"]),
  registrationNumber: z.string().max(60).optional(),
  documentUrl: z.string().max(500).optional(),
  registrar: z.string().max(120).optional(),
});

const DecisionInput = z.object({ approved: z.boolean(), notes: z.string().max(1000).optional() });

const ReviewInput = z.object({
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(20).max(5000),
  overallRating: z.number().int().min(1).max(5),
  workLifeBalance: z.number().int().min(1).max(5).optional(),
  compensation: z.number().int().min(1).max(5).optional(),
  management: z.number().int().min(1).max(5).optional(),
  careerGrowth: z.number().int().min(1).max(5).optional(),
  pros: z.string().max(2000).optional(),
  cons: z.string().max(2000).optional(),
  employmentStatus: z.enum(["current", "former", "interviewed"]).default("former"),
  interviewDifficulty: z.enum(["easy", "average", "hard", "very_hard"]).optional(),
  interviewOutcome: z.enum(["offer", "rejected", "no_response", "withdrew"]).optional(),
  interviewQuestions: z.string().max(2000).optional(),
});

async function main() {
  const db = await createDatabase({ service: SCHEMA, dataDir: path.resolve("var/data/employers") });
  await runMigrations(db, migrationsDir, SCHEMA);
  await db.exec(sharedTablesSQL(SCHEMA));

  const issuer = optionalEnv("JWT_ISSUER") ?? "http://127.0.0.1:4001";
  const identityUrl = optionalEnv("IDENTITY_URL") ?? "http://127.0.0.1:4001";
  const internalSecret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
  const busUrl = optionalEnv("BUS_URL") ?? "http://127.0.0.1:4011";
  const verifier = createTokenVerifier({ issuer, jwksUrl: identityUrl + "/.well-known/jwks.json" });
  const publisher = startOutboxPublisher({ db, schema: SCHEMA, service: SCHEMA, busUrl, secret: internalSecret });

  async function attachOrganisation(userId: string, tenantId: string, organisationId: string) {
    try {
      const res = await fetch(identityUrl + "/v1/internal/users/" + userId + "/organisation", {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-internal-secret": internalSecret },
        body: JSON.stringify({ organisationId, tenantId }),
      });
      if (!res.ok) log.warn({ status: res.status, userId }, "failed to attach organisation to identity user");
    } catch (err) {
      log.warn({ err, userId }, "identity unreachable while attaching organisation");
    }
  }

  async function createOrganisation(input: {
    name: string; tenantId: string | null; createdBy: string | null; type?: string;
    country?: string; city?: string | null; website?: string | null; description?: string | null;
    industry?: string | null; sizeBand?: string | null;
  }) {
    const id = newId("org");
    const base = slugify(input.name);
    const slug = base + "-" + shortCode(4).toLowerCase();
    await db.query(
      "INSERT INTO employers.organisations (id, tenant_id, name, slug, type, industry, size_band, country, city, website, description, created_by) " +
        "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
      [id, input.tenantId, input.name, slug, input.type ?? "sme", input.industry ?? null,
       input.sizeBand ?? null, input.country ?? "NG", input.city ?? null, input.website ?? null,
       input.description ?? null, input.createdBy],
    );
    return { id, slug };
  }

  const service = await createService({
    name: "employers",
    version: "1.0.0",
    port: PORT,
    description: "Employer organisations, verification, branding and company reviews.",
    checks: [{ name: "database", check: () => db.ping() }],
    onShutdown: async () => { publisher.stop(); await db.close(); },
    register: async (app) => {
      const helpers = authHelpers(verifier);

      registerInbox(app, {
        db, schema: SCHEMA, secret: internalSecret, service: SCHEMA,
        handlers: {
          "user.registered": async (evt) => {
            const kind = evt.payload.kind as string;
            if (!["employer", "recruiter", "university", "partner"].includes(kind)) return;
            const tenantId = (evt.payload.tenantId as string) ?? evt.tenantId;
            if (!tenantId) return;
            const existing = await db.query("SELECT id FROM employers.organisations WHERE tenant_id = $1 LIMIT 1", [tenantId]);
            if (existing.length > 0) return;
            const org = await createOrganisation({
              name: (evt.payload.fullName as string) + " organisation",
              tenantId, createdBy: evt.payload.userId as string, country: "NG",
            });
            await attachOrganisation(evt.payload.userId as string, tenantId, org.id);
            await db.transaction(async (tx) => {
              await emitEvent(tx, SCHEMA, SCHEMA, {
                type: "employer.registered", aggregateType: "organisation", aggregateId: org.id,
                tenantId, payload: { organisationId: org.id, name: (evt.payload.fullName as string), tenantId },
              });
            });
          },
          "job.published": async (evt) => {
            const orgId = evt.payload.organisationId as string;
            if (!orgId) return;
            await db.query("UPDATE employers.organisations SET open_jobs = open_jobs + 1 WHERE id = $1", [orgId]);
          },
          "job.expired": async (evt) => {
            const orgId = evt.payload.organisationId as string;
            if (!orgId) return;
            await db.query("UPDATE employers.organisations SET open_jobs = GREATEST(open_jobs - 1, 0) WHERE id = $1", [orgId]);
          },
          "job.closed": async (evt) => {
            const orgId = evt.payload.organisationId as string;
            if (!orgId) return;
            await db.query("UPDATE employers.organisations SET open_jobs = GREATEST(open_jobs - 1, 0) WHERE id = $1", [orgId]);
          },
        },
      });

      app.get("/v1/employers", {
        schema: { tags: ["employers"], summary: "Directory of organisations", security: [] },
        handler: async (req) => {
          const q = req.query as { q?: string; country?: string; industry?: string; limit?: string };
          const limit = Math.min(Number(q.limit) || 20, 50);
          const rows = await db.query(
            "SELECT id, name, slug, type, industry, size_band, country, city, logo_url, description, " +
              "verification_status, open_jobs, rating_avg, review_count FROM employers.organisations " +
              "WHERE status = 'active' AND ($1::text IS NULL OR lower(name) LIKE lower('%' || $1 || '%')) " +
              "AND ($2::text IS NULL OR country = $2) AND ($3::text IS NULL OR industry = $3) " +
              "ORDER BY verification_status = 'verified' DESC, open_jobs DESC, name ASC LIMIT $4",
            [q.q ?? null, q.country ?? null, q.industry ?? null, limit],
          );
          return { organisations: rows };
        },
      });

      app.get("/v1/employers/me", {
        schema: { tags: ["employers"], summary: "Organisation for the signed-in employer" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query("SELECT * FROM employers.organisations WHERE tenant_id = $1 LIMIT 1", [principal.tenantId]);
          if (!rows[0]) throw notFound("No organisation is linked to this account yet");
          return { organisation: rows[0] };
        },
      });

      app.post("/v1/employers", {
        schema: { tags: ["employers"], summary: "Create an organisation" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "org.write");
          const input = parse(CreateOrgInput, req.body);
          if (principal.tenantId) {
            const existing = await db.query("SELECT id FROM employers.organisations WHERE tenant_id = $1 LIMIT 1", [principal.tenantId]);
            if (existing.length > 0) throw conflict("This account already has an organisation", "organisation_exists");
          }
          const org = await createOrganisation({
            ...input, city: input.city ?? null, website: input.website ?? null,
            description: input.description ?? null, industry: input.industry ?? null,
            sizeBand: input.sizeBand ?? null, tenantId: principal.tenantId, createdBy: principal.userId,
          });
          await audit(db, SCHEMA, {
            actorId: principal.userId, tenantId: principal.tenantId, action: "organisation.created",
            resourceType: "organisation", resourceId: org.id, ip: clientIp(req.headers as any, req.ip), requestId: req.id,
          });
          if (principal.tenantId) await attachOrganisation(principal.userId, principal.tenantId, org.id);
          reply.code(201);
          return { organisation: { id: org.id, slug: org.slug } };
        },
      });

      app.get("/v1/employers/:id", {
        schema: { tags: ["employers"], summary: "Public organisation profile", security: [] },
        handler: async (req) => {
          const { id } = req.params as { id: string };
          const rows = await db.query("SELECT * FROM employers.organisations WHERE id = $1 AND status = 'active'", [id]);
          if (!rows[0]) throw notFound("Organisation not found");
          return { organisation: rows[0] };
        },
      });

      app.get("/v1/employers/slug/:slug", {
        schema: { tags: ["employers"], summary: "Public organisation profile by slug", security: [] },
        handler: async (req) => {
          const { slug } = req.params as { slug: string };
          const rows = await db.query("SELECT * FROM employers.organisations WHERE slug = $1 AND status = 'active'", [slug]);
          if (!rows[0]) throw notFound("Organisation not found");
          return { organisation: rows[0] };
        },
      });

      app.patch("/v1/employers/:id", {
        schema: { tags: ["employers"], summary: "Update organisation branding and profile" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "org.write");
          const { id } = req.params as { id: string };
          const rows = await db.query<{ tenant_id: string }>("SELECT tenant_id FROM employers.organisations WHERE id = $1", [id]);
          if (!rows[0]) throw notFound("Organisation not found");
          if (rows[0].tenant_id !== principal.tenantId) throw forbidden("You can only edit your own organisation");
          const input = parse(UpdateOrgInput, req.body);
          await db.query(
            "UPDATE employers.organisations SET name = COALESCE($2, name), industry = COALESCE($3, industry), " +
              "size_band = COALESCE($4, size_band), country = COALESCE($5, country), city = COALESCE($6, city), " +
              "website = COALESCE($7, website), description = COALESCE($8, description), mission = COALESCE($9, mission), " +
              "logo_url = COALESCE($10, logo_url), culture = COALESCE($11, culture), " +
              "benefits = COALESCE($12::text[], benefits), cover_image_url = COALESCE($13, cover_image_url), history = COALESCE($14, history), " +
              "leadership = COALESCE($15::jsonb, leadership), photos = COALESCE($16::jsonb, photos), videos = COALESCE($17::jsonb, videos), " +
              "testimonials = COALESCE($18::jsonb, testimonials), diversity = COALESCE($19, diversity), accessibility = COALESCE($20, accessibility), " +
              "sustainability = COALESCE($21, sustainability), announcements = COALESCE($22::jsonb, announcements), salary_info = COALESCE($23, salary_info), " +
              "interview_insights = COALESCE($24, interview_insights), locations = COALESCE($25::jsonb, locations), legal_entities = COALESCE($26::jsonb, legal_entities), cost_centres = COALESCE($27::jsonb, cost_centres), updated_at = now() WHERE id = $1",
            [id, input.name ?? null, input.industry ?? null, input.sizeBand ?? null, input.country ?? null,
             input.city ?? null, input.website ?? null, input.description ?? null, input.mission ?? null,
             input.logoUrl ?? null, input.culture ?? null, input.benefits ?? null,
             input.coverImageUrl ?? null, input.history ?? null,
             input.leadership ? JSON.stringify(input.leadership) : null,
             input.photos ? JSON.stringify(input.photos) : null,
             input.videos ? JSON.stringify(input.videos) : null,
             input.testimonials ? JSON.stringify(input.testimonials) : null,
             input.diversity ?? null, input.accessibility ?? null, input.sustainability ?? null,
             input.announcements ? JSON.stringify(input.announcements) : null,
             input.salaryInfo ?? null, input.interviewInsights ?? null,
             input.locations ? JSON.stringify(input.locations) : null,
             input.legalEntities ? JSON.stringify(input.legalEntities) : null,
             input.costCentres ? JSON.stringify(input.costCentres) : null],
          );
          await db.transaction(async (tx) => {
            const org = await tx.query<{ name: string; logo_url: string | null; verification_status: string; tenant_id: string | null }>(
              "SELECT name, logo_url, verification_status, tenant_id FROM employers.organisations WHERE id = $1", [id],
            );
            await emitEvent(tx, SCHEMA, SCHEMA, {
              type: "employer.updated", aggregateType: "organisation", aggregateId: id,
              tenantId: org[0]?.tenant_id ?? null,
              payload: { organisationId: id, name: org[0]?.name, logoUrl: org[0]?.logo_url, verified: org[0]?.verification_status === "verified" },
            });
          });
          await audit(db, SCHEMA, {
            actorId: principal.userId, tenantId: principal.tenantId, action: "organisation.updated",
            resourceType: "organisation", resourceId: id, requestId: req.id,
          });
          return { ok: true };
        },
      });

      app.post("/v1/employers/:id/view", {
        schema: { tags: ["employers"], summary: "Record a profile view", security: [] },
        handler: async (req) => {
          const rows = await db.query("SELECT id FROM employers.organisations WHERE id = $1", [(req.params as any).id]);
          if (!rows[0]) throw notFound("Organisation not found");
          await db.query("INSERT INTO employers.org_profile_views (id, org_id) VALUES ($1,$2)", [newId("view"), (req.params as any).id]);
          return { recorded: true };
        },
      });

      app.get("/v1/employers/:id/branding/stats", {
        schema: { tags: ["employers"], summary: "Branding analytics" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          if (principal.organisationId !== (req.params as any).id) throw forbidden("Not your organisation");
          const rows = await db.query<any>(
            "SELECT count(*)::int AS views_30d, count(*) FILTER (WHERE viewed_at > now() - interval '7 days')::int AS views_7d FROM employers.org_profile_views WHERE org_id = $1 AND viewed_at > now() - interval '30 days'",
            [(req.params as any).id],
          );
          return rows[0] ?? { views_30d: 0, views_7d: 0 };
        },
      });

      app.post("/v1/admin/organisations/:id/premium", {
        schema: { tags: ["admin"], summary: "Set premium placement" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "moderation.manage");
          const input = parse(z.object({ premium: z.boolean() }), req.body);
          const result = await db.query<any>("UPDATE employers.organisations SET premium = $2, updated_at = now() WHERE id = $1 RETURNING id, premium", [(req.params as any).id, input.premium]);
          if (!result[0]) throw notFound("Organisation not found");
          return { id: result[0].id, premium: result[0].premium };
        },
      });

      app.get("/v1/employers/:id/units", {
        schema: { tags: ["employers"], summary: "Organisation units and branches" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "org.read");
          if (principal.organisationId !== (req.params as any).id) throw forbidden("Not your organisation");
          return { units: await db.query("SELECT id, parent_id, name, kind, created_at FROM employers.org_units WHERE org_id = $1 ORDER BY created_at", [(req.params as any).id]) };
        },
      });

      app.post("/v1/employers/:id/units", {
        schema: { tags: ["employers"], summary: "Create an organisation unit" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "org.write");
          if (principal.organisationId !== (req.params as any).id) throw forbidden("Not your organisation");
          const input = parse(z.object({ name: z.string().min(2).max(160), kind: z.enum(["department", "branch", "team", "cost_centre"]).default("department"), parentId: z.string().optional() }), req.body);
          const id = newId("unit");
          await db.query("INSERT INTO employers.org_units (id, org_id, parent_id, name, kind) VALUES ($1,$2,$3,$4,$5)", [id, (req.params as any).id, input.parentId ?? null, input.name, input.kind]);
          reply.code(201);
          return { id };
        },
      });

      app.delete("/v1/employers/:id/units/:unitId", {
        schema: { tags: ["employers"], summary: "Delete an organisation unit" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "org.write");
          if (principal.organisationId !== (req.params as any).id) throw forbidden("Not your organisation");
          await db.query("DELETE FROM employers.org_units WHERE id = $1 AND org_id = $2", [(req.params as any).unitId, (req.params as any).id]);
          return { removed: true };
        },
      });

      app.get("/v1/employers/:id/export", {
        schema: { tags: ["employers"], summary: "Export organisation data" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "org.read");
          if (principal.organisationId !== (req.params as any).id) throw forbidden("Not your organisation");
          const org = (await db.query<any>("SELECT * FROM employers.organisations WHERE id = $1", [(req.params as any).id]))[0];
          const [units, verifications] = await Promise.all([
            db.query("SELECT id, name, kind, parent_id FROM employers.org_units WHERE org_id = $1", [(req.params as any).id]),
            db.query("SELECT id, method, status, created_at FROM employers.employer_verifications WHERE org_id = $1", [(req.params as any).id]),
          ]);
          return { exportedAt: new Date().toISOString(), organisation: org, units, verifications };
        },
      });

      app.post("/v1/admin/organisations/:id/suspend", {
        schema: { tags: ["admin"], summary: "Suspend or reactivate an organisation" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "moderation.manage");
          const input = parse(z.object({ suspended: z.boolean(), reason: z.string().max(500).optional() }), req.body);
          const result = await db.query<any>("UPDATE employers.organisations SET status = $2, suspended_at = CASE WHEN $2 = 'suspended' THEN now() ELSE NULL END, suspended_reason = $3, updated_at = now() WHERE id = $1 RETURNING id, status",
            [(req.params as any).id, input.suspended ? "suspended" : "active", input.suspended ? input.reason ?? null : null]);
          if (!result[0]) throw notFound("Organisation not found");
          return result[0];
        },
      });

      app.post("/v1/employers/:id/verification/domain/start", {
        schema: { tags: ["employers"], summary: "Start DNS domain verification" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "org.write");
          if (principal.organisationId !== (req.params as any).id) throw forbidden("Not your organisation");
          const input = parse(z.object({ domain: z.string().regex(/^[a-z0-9.-]+\.[a-z]{2,}$/i).max(200) }), req.body);
          const token = "dexxa-verify-" + randomToken(16);
          await db.query("INSERT INTO employers.employer_verifications (id, org_id, method, status, evidence, submitted_by) VALUES ($1,$2,'domain','pending',$3::jsonb,$4)",
            [newId("ver"), (req.params as any).id, JSON.stringify({ domain: input.domain.toLowerCase(), token }), principal.userId]);
          return { domain: input.domain.toLowerCase(), recordName: "_dexxa." + input.domain.toLowerCase(), recordValue: token };
        },
      });

      app.post("/v1/employers/:id/verification/domain/check", {
        schema: { tags: ["employers"], summary: "Check DNS domain verification" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "org.write");
          if (principal.organisationId !== (req.params as any).id) throw forbidden("Not your organisation");
          const rows = await db.query<any>("SELECT id, evidence FROM employers.employer_verifications WHERE org_id = $1 AND method = 'domain' AND status = 'pending' ORDER BY created_at DESC LIMIT 1", [(req.params as any).id]);
          if (!rows[0]) throw notFound("No pending domain verification");
          const evidence = rows[0].evidence ?? {};
          let records: string[][] = [];
          try { records = await resolveTxt("_dexxa." + evidence.domain); } catch { records = []; }
          const found = records.flat().includes(evidence.token);
          if (!found) return { verified: false, detail: "TXT record not found yet" };
          await db.transaction(async (tx) => {
            await tx.query("UPDATE employers.employer_verifications SET status = 'approved', reviewed_at = now() WHERE id = $1", [rows[0].id]);
            await tx.query("UPDATE employers.organisations SET verification_status = 'verified', verified_at = now(), verified_method = 'domain' WHERE id = $1", [(req.params as any).id]);
          });
          return { verified: true };
        },
      });

      app.post("/v1/employers/:id/verification/renew", {
        schema: { tags: ["employers"], summary: "Renew organisation verification" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "org.write");
          if (principal.organisationId !== (req.params as any).id) throw forbidden("Not your organisation");
          const last = await db.query<any>("SELECT method, evidence FROM employers.employer_verifications WHERE org_id = $1 ORDER BY created_at DESC LIMIT 1", [(req.params as any).id]);
          if (!last[0]) throw badRequest("Submit verification before renewing");
          const id = newId("ver");
          await db.query("INSERT INTO employers.employer_verifications (id, org_id, method, status, evidence, submitted_by) VALUES ($1,$2,$3,'pending',$4::jsonb,$5)",
            [id, (req.params as any).id, last[0].method, JSON.stringify(last[0].evidence ?? {}), principal.userId]);
          await db.query("UPDATE employers.organisations SET verification_status = 'pending', updated_at = now() WHERE id = $1", [(req.params as any).id]);
          reply.code(201);
          return { id, status: "pending" };
        },
      });

      app.post("/v1/employers/:id/verification", {
        schema: { tags: ["employers"], summary: "Submit verification evidence" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "org.write");
          const { id } = req.params as { id: string };
          const input = parse(VerificationInput, req.body);
          const rows = await db.query<{ tenant_id: string }>("SELECT tenant_id FROM employers.organisations WHERE id = $1", [id]);
          if (!rows[0]) throw notFound("Organisation not found");
          if (rows[0].tenant_id !== principal.tenantId) throw forbidden("You can only verify your own organisation");
          const verificationId = newId("ver");
          await db.query(
            "INSERT INTO employers.employer_verifications (id, org_id, method, status, evidence, submitted_by) " +
              "VALUES ($1,$2,$3,'pending',$4::jsonb,$5)",
            [verificationId, id, input.method, JSON.stringify({
              registrationNumber: input.registrationNumber ?? null,
              documentUrl: input.documentUrl ?? null,
              registrar: input.registrar ?? null,
            }), principal.userId],
          );
          await db.query("UPDATE employers.organisations SET verification_status = 'pending', updated_at = now() WHERE id = $1", [id]);
          return { verificationId, status: "pending" };
        },
      });

      app.get("/v1/employers/:id/verification", {
        schema: { tags: ["employers"], summary: "Verification history for an organisation" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const { id } = req.params as { id: string };
          const rows = await db.query<{ tenant_id: string }>("SELECT tenant_id FROM employers.organisations WHERE id = $1", [id]);
          if (!rows[0]) throw notFound("Organisation not found");
          const isAdmin = principal.permissions.includes("org.verify") || principal.permissions.includes("*");
          if (!isAdmin && rows[0].tenant_id !== principal.tenantId) throw forbidden("Not permitted");
          const history = await db.query(
            "SELECT id, method, status, notes, reviewed_at, created_at FROM employers.employer_verifications " +
              "WHERE org_id = $1 ORDER BY created_at DESC LIMIT 20", [id],
          );
          return { verifications: history };
        },
      });

      app.post("/v1/employers/:id/verification/decision", {
        schema: { tags: ["employers"], summary: "Approve or reject a verification (trust & safety)" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "org.verify");
          const { id } = req.params as { id: string };
          const input = parse(DecisionInput, req.body);
          const pending = await db.query<{ id: string }>(
            "SELECT id FROM employers.employer_verifications WHERE org_id = $1 AND status = 'pending' ORDER BY created_at DESC LIMIT 1",
            [id],
          );
          if (!pending[0]) throw notFound("No pending verification for this organisation");
          await db.transaction(async (tx) => {
            await tx.query(
              "UPDATE employers.employer_verifications SET status = $2, notes = $3, reviewed_by = $4, reviewed_at = now() WHERE id = $1",
              [pending[0]!.id, input.approved ? "approved" : "rejected", input.notes ?? null, principal.userId],
            );
            await tx.query(
              "UPDATE employers.organisations SET verification_status = $2, verified_at = CASE WHEN $2 = 'verified' THEN now() ELSE NULL END, " +
                "verified_method = CASE WHEN $2 = 'verified' THEN 'manual_review' ELSE verified_method END, updated_at = now() WHERE id = $1",
              [id, input.approved ? "verified" : "rejected"],
            );
            if (input.approved) {
              const org = await tx.query<{ name: string; logo_url: string | null; tenant_id: string | null }>(
                "SELECT name, logo_url, tenant_id FROM employers.organisations WHERE id = $1", [id],
              );
              await emitEvent(tx, SCHEMA, SCHEMA, {
                type: "employer.verified", aggregateType: "organisation", aggregateId: id,
                tenantId: org[0]?.tenant_id ?? null,
                payload: { organisationId: id, name: org[0]?.name, logoUrl: org[0]?.logo_url, verified: true },
              });
            }
          });
          await audit(db, SCHEMA, {
            actorId: principal.userId, action: "organisation.verification_decided", resourceType: "organisation",
            resourceId: id, requestId: req.id, metadata: { approved: input.approved },
          });
          return { status: input.approved ? "verified" : "rejected" };
        },
      });

      app.get("/v1/admin/verifications", {
        schema: { tags: ["admin"], summary: "Verification queue (administrator)" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "org.verify");
          const status = String((req.query as any).status ?? "pending");
          const rows = await db.query(
            "SELECT v.id, v.org_id, v.method, v.status, v.created_at, o.name AS organisation_name, o.country, o.website " +
              "FROM employers.employer_verifications v JOIN employers.organisations o ON o.id = v.org_id " +
              "WHERE v.status = $1 ORDER BY v.created_at ASC LIMIT 100", [status],
          );
          return { verifications: rows };
        },
      });

      app.get("/v1/admin/organisations", {
        schema: { tags: ["admin"], summary: "Organisation directory for administrators" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "org.read");
          const rows = await db.query(
            "SELECT id, name, slug, type, country, verification_status, open_jobs, created_at FROM employers.organisations " +
              "ORDER BY created_at DESC LIMIT 100",
          );
          return { organisations: rows };
        },
      });

      app.post("/v1/employers/:id/reviews", {
        schema: { tags: ["reviews"], summary: "Submit an anonymous company review" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const { id } = req.params as { id: string };
          const input = parse(ReviewInput, req.body);
          const org = await db.query("SELECT id FROM employers.organisations WHERE id = $1", [id]);
          if (!org[0]) throw notFound("Organisation not found");
          const existing = await db.query<any>("SELECT id FROM employers.company_reviews WHERE org_id = $1 AND author_id = $2", [id, principal.userId]);
          if (existing[0]) throw conflict("You have already reviewed this employer");
          const reviewId = newId("rev");
          await db.query(
            "INSERT INTO employers.company_reviews (id, org_id, author_id, title, body, overall_rating, work_life_balance, " +
              "compensation, management, career_growth, pros, cons, employment_status, moderation_status, interview_difficulty, interview_outcome, interview_questions) " +
              "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'pending',$14,$15,$16)",
            [reviewId, id, principal.userId, input.title, input.body, input.overallRating,
             input.workLifeBalance ?? null, input.compensation ?? null, input.management ?? null,
             input.careerGrowth ?? null, input.pros ?? null, input.cons ?? null, input.employmentStatus,
             input.interviewDifficulty ?? null, input.interviewOutcome ?? null, input.interviewQuestions ?? null],
          );
          reply.code(201);
          return { reviewId, moderationStatus: "pending" };
        },
      });

      app.get("/v1/employers/:id/reviews", {
        schema: { tags: ["reviews"], summary: "Published company reviews", security: [] },
        handler: async (req) => {
          const { id } = req.params as { id: string };
          const q = req.query as { sort?: string; interview?: string; minRating?: string };
          let order = "published_at DESC";
          if (q.sort === "helpful") order = "helpful_count DESC, published_at DESC";
          if (q.sort === "rating") order = "overall_rating DESC, published_at DESC";
          const params: unknown[] = [id];
          let clause = "org_id = $1 AND moderation_status = 'approved'";
          if (q.interview === "true") clause += " AND employment_status = 'interviewed'";
          if (q.minRating) { params.push(Number(q.minRating)); clause += " AND overall_rating >= $" + params.length; }
          const rows = await db.query(
            "SELECT id, title, body, overall_rating, work_life_balance, compensation, management, career_growth, " +
              "pros, cons, employment_status, employer_response, responded_at, interview_difficulty, interview_outcome, interview_questions, " +
              "helpful_count, edited_at, published_at FROM employers.company_reviews WHERE " + clause + " ORDER BY " + order + " LIMIT 50", params,
          );
          return { reviews: rows };
        },
      });

      app.post("/v1/reviews/:id/helpful", {
        schema: { tags: ["reviews"], summary: "Mark a review as helpful" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const { id } = req.params as { id: string };
          const rows = await db.query<any>("SELECT id, author_id FROM employers.company_reviews WHERE id = $1", [id]);
          if (!rows[0]) throw notFound("Review not found");
          if (rows[0].author_id === principal.userId) throw badRequest("You cannot vote on your own review");
          const existing = await db.query("SELECT 1 FROM employers.review_votes WHERE review_id = $1 AND user_id = $2", [id, principal.userId]);
          if (existing.length) {
            await db.query("DELETE FROM employers.review_votes WHERE review_id = $1 AND user_id = $2", [id, principal.userId]);
            await db.query("UPDATE employers.company_reviews SET helpful_count = GREATEST(0, helpful_count - 1) WHERE id = $1", [id]);
          } else {
            await db.query("INSERT INTO employers.review_votes (review_id, user_id) VALUES ($1,$2)", [id, principal.userId]);
            await db.query("UPDATE employers.company_reviews SET helpful_count = helpful_count + 1 WHERE id = $1", [id]);
          }
          const count = await db.query<{ n: number }>("SELECT helpful_count AS n FROM employers.company_reviews WHERE id = $1", [id]);
          return { helpful: count[0]?.n ?? 0, voted: existing.length === 0 };
        },
      });

      app.post("/v1/reviews/:id/report", {
        schema: { tags: ["reviews"], summary: "Report a review" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ reason: z.string().min(3).max(300) }), req.body);
          await db.query("UPDATE employers.company_reviews SET reported_at = now(), report_reason = $2 WHERE id = $1", [(req.params as any).id, input.reason]);
          await audit(db, SCHEMA, { actorId: principal.userId, action: "review.reported", resourceType: "review", resourceId: (req.params as any).id, requestId: req.id });
          return { reported: true };
        },
      });

      app.patch("/v1/reviews/:id", {
        schema: { tags: ["reviews"], summary: "Edit my review" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ title: z.string().min(3).max(120).optional(), body: z.string().min(20).max(5000).optional(), overallRating: z.number().int().min(1).max(5).optional() }), req.body);
          const rows = await db.query<any>("SELECT author_id FROM employers.company_reviews WHERE id = $1", [(req.params as any).id]);
          if (!rows[0]) throw notFound("Review not found");
          if (rows[0].author_id !== principal.userId) throw forbidden("Not your review");
          await db.query("UPDATE employers.company_reviews SET title = COALESCE($2,title), body = COALESCE($3,body), overall_rating = COALESCE($4,overall_rating), edited_at = now() WHERE id = $1",
            [(req.params as any).id, input.title ?? null, input.body ?? null, input.overallRating ?? null]);
          return { updated: true };
        },
      });

      app.post("/v1/employers/:id/reviews/:reviewId/response", {
        schema: { tags: ["reviews"], summary: "Employer response to a review" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          if (principal.organisationId !== (req.params as any).id) throw forbidden("Not your organisation");
          const input = parse(z.object({ response: z.string().min(10).max(3000) }), req.body);
          const result = await db.query<any>("UPDATE employers.company_reviews SET employer_response = $2, responded_at = now() WHERE id = $1 AND org_id = $3 RETURNING id",
            [(req.params as any).reviewId, input.response, (req.params as any).id]);
          if (!result[0]) throw notFound("Review not found");
          return { responded: true };
        },
      });

      app.get("/v1/employers/:id/reviews/analytics", {
        schema: { tags: ["reviews"], summary: "Review analytics", security: [] },
        handler: async (req) => {
          const rows = await db.query<any>(
            "SELECT count(*)::int AS reviews, round(avg(overall_rating)::numeric, 2) AS overall, round(avg(work_life_balance)::numeric, 2) AS work_life, " +
              "round(avg(compensation)::numeric, 2) AS compensation, round(avg(management)::numeric, 2) AS management, round(avg(career_growth)::numeric, 2) AS growth, " +
              "count(*) FILTER (WHERE employment_status = 'current')::int AS current_employees " +
              "FROM employers.company_reviews WHERE org_id = $1 AND moderation_status = 'approved'", [(req.params as any).id]);
          const configRows = await db.query<any>("SELECT weights, min_reviews FROM employers.review_rating_config WHERE org_id = $1", [(req.params as any).id]);
          const config = configRows[0] ?? { weights: { workLifeBalance: 1, compensation: 1, management: 1, careerGrowth: 1 }, min_reviews: 3 };
          const row = rows[0] ?? {};
          const minimum = Number(config.min_reviews ?? 3);
          if ((row.reviews ?? 0) < minimum) return { suppressed: true, reviews: row.reviews ?? 0, minimumReviews: minimum };
          const weights = config.weights ?? {};
          const dimensions: Array<[string, number | null, number]> = [
            ["workLifeBalance", row.work_life, Number(weights.workLifeBalance ?? 1)],
            ["compensation", row.compensation, Number(weights.compensation ?? 1)],
            ["management", row.management, Number(weights.management ?? 1)],
            ["careerGrowth", row.growth, Number(weights.careerGrowth ?? 1)],
          ];
          const weighted = dimensions.reduce((sum, [, value, weight]) => sum + (value ? Number(value) * weight : 0), 0);
          const totalWeight = dimensions.reduce((sum, [, value, weight]) => sum + (value ? weight : 0), 0);
          const weightedOverall = totalWeight > 0 ? Math.round((weighted / totalWeight) * 100) / 100 : null;
          return { suppressed: false, ...row, weightedOverall, weights, minimumReviews: minimum };
        },
      });

      app.post("/v1/employers/:id/reviews/:reviewId/dispute", {
        schema: { tags: ["reviews"], summary: "Dispute a review" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          if (principal.organisationId !== (req.params as any).id) throw forbidden("Not your organisation");
          const input = parse(z.object({ reason: z.string().min(10).max(1000) }), req.body);
          const review = await db.query<any>("SELECT id FROM employers.company_reviews WHERE id = $1 AND org_id = $2", [(req.params as any).reviewId, (req.params as any).id]);
          if (!review[0]) throw notFound("Review not found");
          const id = newId("disp");
          await db.query("INSERT INTO employers.review_disputes (id, review_id, org_id, reason, created_by) VALUES ($1,$2,$3,$4,$5)",
            [id, review[0].id, (req.params as any).id, input.reason, principal.userId]);
          reply.code(201);
          return { id, status: "open" };
        },
      });

      app.get("/v1/admin/review-disputes", {
        schema: { tags: ["admin"], summary: "Review disputes" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "moderation.manage");
          return { disputes: await db.query("SELECT d.id, d.review_id, d.org_id, d.reason, d.status, d.created_at, r.title AS review_title FROM employers.review_disputes d JOIN employers.company_reviews r ON r.id = d.review_id ORDER BY d.created_at DESC") };
        },
      });

      app.post("/v1/admin/review-disputes/:id/resolve", {
        schema: { tags: ["admin"], summary: "Resolve a review dispute" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "moderation.manage");
          const input = parse(z.object({ action: z.enum(["uphold", "remove"]), note: z.string().max(1000).optional() }), req.body);
          const disputes = await db.query<any>("SELECT * FROM employers.review_disputes WHERE id = $1", [(req.params as any).id]);
          if (!disputes[0]) throw notFound("Dispute not found");
          await db.transaction(async (tx) => {
            await tx.query("UPDATE employers.review_disputes SET status = $2, resolution = $3, resolved_at = now() WHERE id = $1", [disputes[0].id, input.action === "remove" ? "removed" : "upheld", input.note ?? null]);
            if (input.action === "remove") {
              await tx.query("UPDATE employers.company_reviews SET moderation_status = 'rejected' WHERE id = $1", [disputes[0].review_id]);
            }
          });
          return { id: disputes[0].id, status: input.action === "remove" ? "removed" : "upheld" };
        },
      });

      app.get("/v1/employers/:id/reviews/config", {
        schema: { tags: ["reviews"], summary: "Rating configuration", security: [] },
        handler: async (req) => {
          const rows = await db.query<any>("SELECT weights, min_reviews FROM employers.review_rating_config WHERE org_id = $1", [(req.params as any).id]);
          const row = rows[0] ?? { weights: { workLifeBalance: 1, compensation: 1, management: 1, careerGrowth: 1 }, min_reviews: 3 };
          return { weights: row.weights, minReviews: row.min_reviews };
        },
      });

      app.put("/v1/employers/:id/reviews/config", {
        schema: { tags: ["reviews"], summary: "Update rating configuration" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          if (principal.organisationId !== (req.params as any).id) throw forbidden("Not your organisation");
          const input = parse(z.object({
            weights: z.object({ workLifeBalance: z.number().min(0).max(5), compensation: z.number().min(0).max(5), management: z.number().min(0).max(5), careerGrowth: z.number().min(0).max(5) }),
            minReviews: z.number().int().min(1).max(50).default(3),
          }), req.body);
          await db.query(
            "INSERT INTO employers.review_rating_config (org_id, weights, min_reviews, updated_by, updated_at) VALUES ($1,$2::jsonb,$3,$4,now()) " +
              "ON CONFLICT (org_id) DO UPDATE SET weights = $2::jsonb, min_reviews = $3, updated_by = $4, updated_at = now()",
            [(req.params as any).id, JSON.stringify(input.weights), input.minReviews, principal.userId],
          );
          return { updated: true, weights: input.weights, minReviews: input.minReviews };
        },
      });

      app.get("/v1/admin/review-anomalies", {
        schema: { tags: ["admin"], summary: "Review burst anomalies" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "moderation.manage");
          const rows = await db.query(
            "SELECT org_id, date_trunc('day', published_at) AS day, count(*)::int AS reviews FROM employers.company_reviews " +
              "WHERE moderation_status = 'approved' AND published_at > now() - interval '30 days' GROUP BY org_id, day HAVING count(*) >= 3 ORDER BY reviews DESC LIMIT 50",
          );
          return { anomalies: rows, threshold: 3 };
        },
      });

      app.post("/v1/employers/:id/reviews/:reviewId/moderate", {
        schema: { tags: ["reviews"], summary: "Approve or reject a review" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "moderation.manage");
          const { id, reviewId } = req.params as { id: string; reviewId: string };
          const input = parse(z.object({ approved: z.boolean() }), req.body);
          await db.transaction(async (tx) => {
            await tx.query(
              "UPDATE employers.company_reviews SET moderation_status = $3, published_at = CASE WHEN $3 = 'approved' THEN now() ELSE NULL END " +
                "WHERE id = $1 AND org_id = $2",
              [reviewId, id, input.approved ? "approved" : "rejected"],
            );
            await tx.query(
              "UPDATE employers.organisations o SET review_count = sub.n, rating_avg = sub.avg FROM (" +
                "SELECT count(*)::int AS n, round(avg(overall_rating)::numeric, 2) AS avg FROM employers.company_reviews " +
                "WHERE org_id = $1 AND moderation_status = 'approved') sub WHERE o.id = $1", [id],
            );
          });
          return { moderated: true };
        },
      });
    },
  });

  service.app.log.info("employers ready");
}

main().catch((err) => { log.error({ err }, "employers failed to start"); process.exit(1); });
