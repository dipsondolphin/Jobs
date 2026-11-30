import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";
import {
  audit, authHelpers, clientIp, conflict, createDatabase, createService, createTokenVerifier,
  emitEvent, envInt, forbidden, loadDotEnv, newId, notFound, optionalEnv, parse,
  registerInbox, requirePermission, runMigrations, shortCode, sharedTablesSQL, slugify,
  startOutboxPublisher, createLogger, badRequest, unprocessable, validationFailed,
  backgroundWorkersEnabled,
} from "@dexxa/kernel";
import { CreateJobInput, CreateJobInputBase } from "@dexxa/contracts";
import { createHash } from "node:crypto";
import { appendFile } from "node:fs/promises";

loadDotEnv();
const log = createLogger("jobs");
const PORT = envInt("JOBS_PORT", 4003);
const SCHEMA = "jobs";
const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "migrations");

const UpdateJobInput = CreateJobInputBase.partial().extend({
  status: z.enum(["draft", "pending_approval", "approved", "paused", "closed"]).optional(),
});

function duplicateHashValue(title: string, organisationId: string, city: string): string {
  return createHash("sha256").update([title.toLowerCase(), organisationId, city.toLowerCase()].join("|")).digest("hex");
}

async function main() {
  const db = await createDatabase({ service: SCHEMA, dataDir: path.resolve("var/data/jobs") });
  await runMigrations(db, migrationsDir, SCHEMA);
  await db.exec(sharedTablesSQL(SCHEMA));

  const issuer = optionalEnv("JWT_ISSUER") ?? "http://127.0.0.1:4001";
  const identityUrl = optionalEnv("IDENTITY_URL") ?? "http://127.0.0.1:4001";
  const employersUrl = optionalEnv("EMPLOYERS_URL") ?? "http://127.0.0.1:4002";
  const internalSecret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
  const busUrl = optionalEnv("BUS_URL") ?? "http://127.0.0.1:4011";
  const verifier = createTokenVerifier({ issuer, jwksUrl: identityUrl + "/.well-known/jwks.json" });
  const publisher = startOutboxPublisher({ db, schema: SCHEMA, service: SCHEMA, busUrl, secret: internalSecret });
  const companyCache = new Map<string, { name: string; logoUrl: string | null; verified: boolean }>();

  async function companyFor(orgId: string) {
    const cached = companyCache.get(orgId);
    if (cached) return cached;
    const rows = await db.query<{ name: string; logo_url: string | null; verified: boolean }>(
      "SELECT name, logo_url, verified FROM jobs.company_snapshots WHERE organisation_id = $1", [orgId],
    );
    if (rows[0]) {
      const value = { name: rows[0].name, logoUrl: rows[0].logo_url, verified: rows[0].verified };
      companyCache.set(orgId, value);
      return value;
    }
    try {
      const res = await fetch(employersUrl + "/v1/employers/" + orgId);
      if (res.ok) {
        const body = (await res.json()) as any;
        const value = {
          name: body.organisation.name as string,
          logoUrl: (body.organisation.logo_url as string | null) ?? null,
          verified: body.organisation.verification_status === "verified",
        };
        await db.query(
          "INSERT INTO jobs.company_snapshots (organisation_id, name, logo_url, verified) VALUES ($1,$2,$3,$4) " +
            "ON CONFLICT (organisation_id) DO UPDATE SET name = $2, logo_url = $3, verified = $4, updated_at = now()",
          [orgId, value.name, value.logoUrl, value.verified],
        );
        companyCache.set(orgId, value);
        return value;
      }
    } catch (err) {
      log.warn({ err, orgId }, "employers service unavailable while hydrating company");
    }
    return { name: "Confidential employer", logoUrl: null, verified: false };
  }

  function snapshot(row: any, company: { name: string; logoUrl: string | null; verified: boolean }, locations: any[], skills: string[]) {
    return {
      id: row.id, organisationId: row.organisation_id, title: row.title, slug: row.slug,
      summary: row.summary, description: row.description, status: row.status,
      employmentType: row.employment_type, arrangement: row.arrangement,
      experienceLevel: row.experience_level, industry: row.industry, occupation: row.occupation,
      salaryMin: row.salary_visible ? row.salary_min : null,
      salaryMax: row.salary_visible ? row.salary_max : null,
      currency: row.salary_visible ? row.currency : null,
      salaryPeriod: row.salary_visible ? row.salary_period : null,
      salaryVisible: row.salary_visible,
      visaSponsorship: row.visa_sponsorship, relocationSupport: row.relocation_support,
      benefits: row.benefits, requirements: row.requirements, responsibilities: row.responsibilities, preferredQualifications: row.preferred_qualifications ?? [],
      screeningQuestions: row.screening_questions, applicationMode: row.application_mode,
      externalApplyUrl: row.external_apply_url, visibility: row.visibility,
      isGraduateFriendly: row.is_graduate_friendly, accessibilityFriendly: row.accessibility_friendly,
      publishedAt: row.published_at, postedAt: row.published_at ?? row.created_at, closesAt: row.closes_at,
      companyName: company.name, companyLogoUrl: company.logoUrl, companyVerified: company.verified,
      locations: locations.map((l) => ({ country: l.country, region: l.region, city: l.city, isRemote: l.is_remote })),
      skills,
    };
  }

  async function loadJob(id: string) {
    const rows = await db.query<any>("SELECT * FROM jobs.jobs WHERE id = $1", [id]);
    return rows[0] ?? null;
  }

  async function jobLocations(id: string) {
    return db.query<any>("SELECT country, region, city, is_remote, remote_scope FROM jobs.job_locations WHERE job_id = $1 ORDER BY id", [id]);
  }

  async function jobSkills(id: string) {
    const rows = await db.query<{ skill: string }>("SELECT skill FROM jobs.job_skills WHERE job_id = $1 ORDER BY skill", [id]);
    return rows.map((r) => r.skill);
  }

  function toCard(row: any, company: { name: string; logoUrl: string | null; verified: boolean }, locations: any[], skills: string[]) {
    const primary = locations[0] ?? { country: row.country, city: null, is_remote: false };
    return {
      id: row.id, title: row.title, companyName: company.name, companyLogoUrl: company.logoUrl,
      companyVerified: company.verified, employmentType: row.employment_type, arrangement: row.arrangement,
      experienceLevel: row.experience_level, city: primary.city ?? null, country: primary.country,
      isRemote: primary.is_remote ?? false, salaryMin: row.salary_visible ? row.salary_min : null,
      salaryMax: row.salary_visible ? row.salary_max : null, currency: row.salary_visible ? row.currency : null,
      salaryPeriod: row.salary_visible ? row.salary_period : null,
      postedAt: row.published_at ?? row.created_at, closesAt: row.closes_at,
      isGraduateFriendly: row.is_graduate_friendly, visaSponsorship: row.visa_sponsorship,
      skills, featured: false,
    };
  }

  const CONFIG_URL = optionalEnv("CONFIG_URL") ?? "http://127.0.0.1:4014";
  let settingsCache: { at: number; values: Record<string, unknown> } | null = null;
  async function platformSettings(): Promise<Record<string, unknown>> {
    try {
      const res = await fetch(CONFIG_URL + "/v1/internal/settings", {
        headers: { "x-internal-secret": optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret" },
        signal: AbortSignal.timeout(1500),
      });
      if (res.ok) {
        const data = await res.json() as { values: Record<string, unknown> };
        settingsCache = { at: Date.now(), values: data.values };
        return data.values;
      }
    } catch { /* fall back to defaults */ }
    return settingsCache?.values ?? {};
  }

  const service = await createService({
    name: "jobs",
    version: "1.0.0",
    port: PORT,
    description: "Job requisitions, postings, lifecycle, publishing and versioning.",
    checks: [{ name: "database", check: () => db.ping() }],
    onShutdown: async () => { publisher.stop(); await db.close(); },
    register: async (app) => {
      const helpers = authHelpers(verifier);
      app.addHook("onError", async (_req, _reply, err) => {
        try { await appendFile("var/jobs-errors.log", new Date().toISOString() + " " + (err?.stack ?? String(err)) + "\n"); } catch { /* ignore */ }
      });

      registerInbox(app, {
        db, schema: SCHEMA, secret: internalSecret, service: SCHEMA,
        handlers: {
          "employer.verified": async (evt) => {
            await db.query(
              "INSERT INTO jobs.company_snapshots (organisation_id, name, logo_url, verified) VALUES ($1,$2,$3,true) " +
                "ON CONFLICT (organisation_id) DO UPDATE SET name = $2, logo_url = $3, verified = true, updated_at = now()",
              [evt.payload.organisationId, evt.payload.name ?? "Employer", evt.payload.logoUrl ?? null],
            );
            companyCache.delete(evt.payload.organisationId as string);
          },
          "employer.updated": async (evt) => {
            await db.query(
              "INSERT INTO jobs.company_snapshots (organisation_id, name, logo_url, verified) VALUES ($1,$2,$3,$4) " +
                "ON CONFLICT (organisation_id) DO UPDATE SET name = $2, logo_url = $3, verified = $4, updated_at = now()",
              [evt.payload.organisationId, evt.payload.name ?? "Employer", evt.payload.logoUrl ?? null, Boolean(evt.payload.verified)],
            );
            companyCache.delete(evt.payload.organisationId as string);
          },
          "application.submitted": async (evt) => {
            await db.query("UPDATE jobs.jobs SET application_count = application_count + 1 WHERE id = $1", [evt.payload.jobId]);
          },
        },
      });

      app.post("/v1/jobs", {
        schema: { tags: ["jobs"], summary: "Create a job (draft)" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "jobs.write");
          if (!principal.organisationId) throw badRequest("Create an organisation before posting jobs");
          const input = parse(CreateJobInput, req.body);
          const settings = await platformSettings();
          if (settings["jobs.require_salary_range"] === true && (input.salaryMin === undefined || input.salaryMin === null || input.salaryMax === undefined || input.salaryMax === null)) {
            throw unprocessable("Platform policy requires a published salary range for every vacancy");
          }
          const expiryDays = Number(settings["jobs.default_expiry_days"] ?? 45);
          const closesAt = input.closesAt ?? new Date(Date.now() + (Number.isFinite(expiryDays) ? expiryDays : 45) * 86_400_000).toISOString();
          const id = newId("job");
          const slug = slugify(input.title) + "-" + shortCode(5).toLowerCase();

          const roles = principal.roles ?? [];
          const needsApproval = settings["jobs.require_approval"] === true && !roles.includes("employer_owner") && !roles.includes("employer_admin");
          const approvalStatus = needsApproval ? "pending" : "approved";
          const firstCity = input.locations?.[0]?.city ?? "";
          const duplicateHash = duplicateHashValue(input.title, principal.organisationId, firstCity);
          if (!input.allowDuplicate) {
            const dupes = await db.query<{ id: string }>("SELECT id FROM jobs.jobs WHERE duplicate_hash = $1 AND status IN ('draft','scheduled','published','paused') LIMIT 1", [duplicateHash]);
            if (dupes[0]) throw conflict("A similar vacancy already exists (" + dupes[0].id + "). Pass allowDuplicate to create it anyway.");
          }

          await db.transaction(async (tx) => {
            await tx.query(
              "INSERT INTO jobs.jobs (id, organisation_id, tenant_id, created_by, title, slug, summary, description, employment_type, " +
                "arrangement, experience_level, industry, occupation, salary_min, salary_max, currency, salary_period, salary_visible, " +
                "visa_sponsorship, relocation_support, benefits, requirements, responsibilities, screening_questions, application_mode, " +
                "external_apply_url, visibility, is_graduate_friendly, accessibility_friendly, closes_at, publish_at, approval_status, duplicate_hash, preferred_qualifications) " +
                "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21::text[],$22::text[],$23::text[]," +
                "$24::jsonb,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34)",
              [id, principal.organisationId, principal.tenantId, principal.userId, input.title, slug,
               input.summary ?? null, input.description, input.employmentType, input.arrangement,
               input.experienceLevel, input.industry ?? null, input.occupation ?? null,
               input.salary?.min ?? null, input.salary?.max ?? null, input.salary?.currency ?? null,
               input.salary?.period ?? null, input.salaryVisible, input.visaSponsorship, input.relocationSupport,
               input.benefits, input.requirements, input.responsibilities, JSON.stringify(input.screeningQuestions),
               input.applicationMode, input.externalApplyUrl ?? null, input.visibility,
               input.isGraduateFriendly, input.accessibilityFriendly, closesAt, input.publishAt ?? null, approvalStatus, duplicateHash, input.preferredQualifications ?? []],
            );
            for (const loc of input.locations) {
              await tx.query(
                "INSERT INTO jobs.job_locations (job_id, country, region, city, is_remote, remote_scope) VALUES ($1,$2,$3,$4,$5,$6)",
                [id, loc.country, loc.region ?? null, loc.city ?? null, loc.isRemote, loc.remoteScope ?? null],
              );
            }
            for (const skill of input.skills) {
              await tx.query("INSERT INTO jobs.job_skills (job_id, skill) VALUES ($1,$2) ON CONFLICT DO NOTHING", [id, skill]);
            }
            await emitEvent(tx, SCHEMA, SCHEMA, {
              type: "job.created", aggregateType: "job", aggregateId: id, tenantId: principal.tenantId,
              traceId: req.id, payload: { jobId: id, organisationId: principal.organisationId, title: input.title },
            });
          });

          reply.code(201);
          return { job: { id, slug, status: "draft" } };
        },
      });

      app.post("/v1/org/ads/campaigns", {
        schema: { tags: ["ads"], summary: "Create a sponsored job campaign" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "jobs.write");
          const input = parse(z.object({ jobId: z.string().min(3), name: z.string().min(2).max(120), headline: z.string().max(160).optional(), budget: z.number().int().min(0).default(0), cpc: z.number().int().min(1).default(100), startsAt: z.string().optional(), endsAt: z.string().optional() }), req.body);
          const job = await db.query<any>("SELECT id FROM jobs.jobs WHERE id = $1 AND organisation_id = $2", [input.jobId, principal.organisationId]);
          if (!job[0]) throw notFound("Job not found");
          const id = newId("ad");
          await db.query("INSERT INTO jobs.ad_campaigns (id, organisation_id, job_id, name, headline, budget, cpc, starts_at, ends_at, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,coalesce($8::timestamptz, now()),$9,$10)", [id, principal.organisationId, input.jobId, input.name, input.headline ?? null, input.budget, input.cpc, input.startsAt ?? null, input.endsAt ?? null, principal.userId]);
          reply.code(201);
          return { id };
        },
      });

      app.get("/v1/org/ads/campaigns", {
        schema: { tags: ["ads"], summary: "My sponsored campaigns" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          if (!principal.organisationId) return { campaigns: [] };
          return { campaigns: await db.query("SELECT id, job_id, name, headline, budget, spent, cpc, impressions, clicks, status, starts_at, ends_at FROM jobs.ad_campaigns WHERE organisation_id = $1 ORDER BY created_at DESC", [principal.organisationId]) };
        },
      });

      app.get("/v1/ads/active", {
        schema: { tags: ["ads"], summary: "Active sponsored job", security: [] },
        handler: async () => {
          const rows = await db.query<any>(
            "SELECT c.id, c.job_id, c.name, c.headline, c.cpc, j.title, j.slug, j.organisation_id FROM jobs.ad_campaigns c JOIN jobs.jobs j ON j.id = c.job_id WHERE c.status = 'active' AND j.status = 'published' AND c.starts_at <= now() AND (c.ends_at IS NULL OR c.ends_at > now()) ORDER BY c.created_at DESC LIMIT 1",
          );
          return { campaign: rows[0] ?? null };
        },
      });

      app.post("/v1/ads/:id/impression", {
        schema: { tags: ["ads"], summary: "Record an ad impression", security: [] },
        handler: async (req, reply) => {
          await db.query("UPDATE jobs.ad_campaigns SET impressions = impressions + 1 WHERE id = $1", [(req.params as any).id]);
          reply.code(204);
          return null;
        },
      });

      app.post("/v1/ads/:id/click", {
        schema: { tags: ["ads"], summary: "Record an ad click", security: [] },
        handler: async (req) => {
          const rows = await db.query<any>("UPDATE jobs.ad_campaigns SET clicks = clicks + 1, spent = spent + cpc WHERE id = $1 RETURNING job_id", [(req.params as any).id]);
          if (!rows[0]) throw notFound("Campaign not found");
          return { jobId: rows[0].job_id };
        },
      });

      app.get("/v1/admin/ads/analytics", {
        schema: { tags: ["ads"], summary: "Platform ad performance" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "analytics.read");
          const totals = await db.query<any>("SELECT count(*)::int AS campaigns, coalesce(sum(impressions),0)::int AS impressions, coalesce(sum(clicks),0)::int AS clicks, coalesce(sum(spent),0)::int AS spent, coalesce(sum(budget),0)::int AS budget FROM jobs.ad_campaigns");
          const campaigns = await db.query<any>("SELECT c.id, c.name, c.job_id, j.title, c.impressions, c.clicks, c.spent, c.budget, c.status FROM jobs.ad_campaigns c JOIN jobs.jobs j ON j.id = c.job_id ORDER BY c.impressions DESC LIMIT 50");
          return { totals: totals[0] ?? {}, campaigns };
        },
      });

      app.get("/v1/jobs/mine", {
        schema: { tags: ["jobs"], summary: "Jobs owned by the signed-in employer" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          if (!principal.organisationId) return { jobs: [] };
          const status = (req.query as { status?: string }).status;
          const rows = await db.query<any>(
            "SELECT j.*, (SELECT count(*)::int FROM jobs.job_locations l WHERE l.job_id = j.id) AS location_count " +
              "FROM jobs.jobs j WHERE j.organisation_id = $1 AND ($2::text IS NULL OR j.status = $2) " +
              "ORDER BY j.updated_at DESC LIMIT 100",
            [principal.organisationId, status ?? null],
          );
          return { jobs: rows };
        },
      });

      app.get("/v1/organisations/:orgId/jobs", {
        schema: { tags: ["jobs"], summary: "Published jobs for an organisation", security: [] },
        handler: async (req) => {
          const { orgId } = req.params as { orgId: string };
          const company = await companyFor(orgId);
          const rows = await db.query<any>(
            "SELECT * FROM jobs.jobs WHERE organisation_id = $1 AND status = 'published' AND visibility = 'public' " +
              "ORDER BY published_at DESC LIMIT 50", [orgId],
          );
          const cards = [];
          for (const row of rows) {
            cards.push(toCard(row, company, await jobLocations(row.id), await jobSkills(row.id)));
          }
          return { jobs: cards };
        },
      });

      app.get("/v1/jobs/:id", {
        schema: { tags: ["jobs"], summary: "Job detail", security: [] },
        handler: async (req) => {
          const { id } = req.params as { id: string };
          const row = await loadJob(id);
          if (!row) throw notFound("Job not found");
          const principal = await helpers.optional(req);
          const isOwner = principal?.organisationId && principal.organisationId === row.organisation_id;
          const isAdmin = principal?.permissions.includes("jobs.approve") || principal?.permissions.includes("*");
          if (row.status !== "published" && !isOwner && !isAdmin) throw notFound("Job not found");
          const company = await companyFor(row.organisation_id);
          const locations = await jobLocations(id);
          const skills = await jobSkills(id);
          return {
            job: {
              ...snapshot(row, company, locations, skills),
              viewCount: row.view_count, applicationCount: row.application_count,
              version: row.version, createdAt: row.created_at, updatedAt: row.updated_at,
            },
          };
        },
      });

      app.get("/v1/admin/jobs", {
        schema: { tags: ["admin"], summary: "Moderation queue across all employers" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "jobs.approve");
          const q = req.query as { status?: string; q?: string; limit?: string };
          const rows = await db.query(
            "SELECT j.id, j.title, j.organisation_id, j.status, j.created_at, j.published_at, c.name AS company_name " +
              "FROM jobs.jobs j LEFT JOIN jobs.company_snapshots c ON c.organisation_id = j.organisation_id " +
              "WHERE ($1::text IS NULL OR j.status = $1) AND ($2::text IS NULL OR j.title ILIKE '%' || $2 || '%') " +
              "ORDER BY j.created_at DESC LIMIT $3",
            [q.status ?? null, q.q ?? null, Math.min(Number(q.limit) || 50, 200)],
          );
          return { jobs: rows };
        },
      });

      app.post("/v1/admin/jobs/:id/moderate", {
        schema: { tags: ["admin"], summary: "Approve or reject a vacancy" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "jobs.approve");
          const { id } = req.params as { id: string };
          const input = parse(z.object({ action: z.enum(["approve", "reject"]), reason: z.string().max(500).optional() }), req.body);
          const rows = await db.query<any>("SELECT * FROM jobs.jobs WHERE id = $1", [id]);
          if (!rows[0]) throw notFound("Job not found");
          const status = input.action === "approve" ? "approved" : "rejected";
          await db.transaction(async (tx) => {
            await tx.query("UPDATE jobs.jobs SET status = $2, updated_at = now() WHERE id = $1", [id, status]);
            await emitEvent(tx, SCHEMA, SCHEMA, {
              type: input.action === "approve" ? "job.approved" : "job.rejected",
              aggregateType: "job", aggregateId: id,
              payload: { jobId: id, organisationId: rows[0].organisation_id, reason: input.reason ?? null },
            });
          });
          await audit(db, SCHEMA, {
            actorId: principal.userId, actorType: "admin", action: "job.moderated", resourceType: "job",
            resourceId: id, requestId: req.id, metadata: { decision: status, reason: input.reason ?? null },
          });
          return { id, status };
        },
      });

      app.post("/v1/jobs/:id/view", {
        schema: { tags: ["jobs"], summary: "Record a job view", security: [] },
        handler: async (req) => {
          const { id } = req.params as { id: string };
          await db.query("UPDATE jobs.jobs SET view_count = view_count + 1 WHERE id = $1", [id]);
          return { ok: true };
        },
      });

      app.patch("/v1/jobs/:id", {
        schema: { tags: ["jobs"], summary: "Update a job" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "jobs.write");
          const { id } = req.params as { id: string };
          const row = await loadJob(id);
          if (!row) throw notFound("Job not found");
          if (row.organisation_id !== principal.organisationId) throw forbidden("You can only edit your own jobs");
          if (["closed", "expired"].includes(row.status)) throw badRequest("This job can no longer be edited");
          const input = parse(UpdateJobInput, req.body);

          await db.transaction(async (tx) => {
            await tx.query(
              "UPDATE jobs.jobs SET title = COALESCE($2, title), summary = COALESCE($3, summary), description = COALESCE($4, description), " +
                "employment_type = COALESCE($5, employment_type), arrangement = COALESCE($6, arrangement), " +
                "experience_level = COALESCE($7, experience_level), industry = COALESCE($8, industry), occupation = COALESCE($9, occupation), " +
                "salary_min = COALESCE($10, salary_min), salary_max = COALESCE($11, salary_max), currency = COALESCE($12, currency), " +
                "salary_period = COALESCE($13, salary_period), salary_visible = COALESCE($14, salary_visible), " +
                "visa_sponsorship = COALESCE($15, visa_sponsorship), relocation_support = COALESCE($16, relocation_support), " +
                "benefits = COALESCE($17::text[], benefits), requirements = COALESCE($18::text[], requirements), " +
                "responsibilities = COALESCE($19::text[], responsibilities), closes_at = COALESCE($20, closes_at), " +
                "application_mode = COALESCE($21, application_mode), external_apply_url = COALESCE($22, external_apply_url), " +
                "visibility = COALESCE($23, visibility), is_graduate_friendly = COALESCE($24, is_graduate_friendly), " +
                "accessibility_friendly = COALESCE($25, accessibility_friendly), version = version + 1, updated_at = now() " +
                "WHERE id = $1",
              [id, input.title ?? null, input.summary ?? null, input.description ?? null,
               input.employmentType ?? null, input.arrangement ?? null, input.experienceLevel ?? null,
               input.industry ?? null, input.occupation ?? null, input.salary?.min ?? null,
               input.salary?.max ?? null, input.salary?.currency ?? null, input.salary?.period ?? null,
               input.salaryVisible ?? null, input.visaSponsorship ?? null, input.relocationSupport ?? null,
               input.benefits ?? null, input.requirements ?? null, input.responsibilities ?? null,
               input.closesAt ?? null, input.applicationMode ?? null, input.externalApplyUrl ?? null,
               input.visibility ?? null, input.isGraduateFriendly ?? null, input.accessibilityFriendly ?? null],
            );
            if (input.locations) {
              await tx.query("DELETE FROM jobs.job_locations WHERE job_id = $1", [id]);
              for (const loc of input.locations) {
                await tx.query(
                  "INSERT INTO jobs.job_locations (job_id, country, region, city, is_remote, remote_scope) VALUES ($1,$2,$3,$4,$5,$6)",
                  [id, loc.country, loc.region ?? null, loc.city ?? null, loc.isRemote, loc.remoteScope ?? null],
                );
              }
            }
            if (input.skills) {
              await tx.query("DELETE FROM jobs.job_skills WHERE job_id = $1", [id]);
              for (const skill of input.skills) {
                await tx.query("INSERT INTO jobs.job_skills (job_id, skill) VALUES ($1,$2) ON CONFLICT DO NOTHING", [id, skill]);
              }
            }
            const updated = await tx.query<any>("SELECT * FROM jobs.jobs WHERE id = $1", [id]);
            await tx.query(
              "INSERT INTO jobs.job_versions (id, job_id, version, snapshot, changed_by) VALUES ($1,$2,$3,$4::jsonb,$5)",
              [newId("jv"), id, updated[0]!.version, JSON.stringify(updated[0]), principal.userId],
            );
            if (updated[0]!.status === "published") {
              const company = await companyFor(updated[0]!.organisation_id);
              const locations = await tx.query<any>("SELECT country, region, city, is_remote FROM jobs.job_locations WHERE job_id = $1", [id]);
              const skills = await tx.query<{ skill: string }>("SELECT skill FROM jobs.job_skills WHERE job_id = $1", [id]);
              await emitEvent(tx, SCHEMA, SCHEMA, {
                type: "job.updated", aggregateType: "job", aggregateId: id, tenantId: principal.tenantId,
                payload: snapshot(updated[0]!, company, locations, skills.map((s) => s.skill)),
              });
            }
          });
          return { ok: true };
        },
      });

      app.post("/v1/jobs/:id/schedule", {
        schema: { tags: ["jobs"], summary: "Schedule publication" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "jobs.publish");
          const { id } = req.params as { id: string };
          const input = parse(z.object({ publishAt: z.string().datetime() }), req.body);
          const row = await loadJob(id);
          if (!row) throw notFound("Job not found");
          if (row.organisation_id !== principal.organisationId) throw forbidden("Not your job");
          if (row.approval_status === "pending") throw conflict("Awaiting owner approval");
          if (!["draft", "paused", "scheduled"].includes(row.status)) throw badRequest("Job cannot be scheduled in its current state");
          await db.query("UPDATE jobs.jobs SET status = 'scheduled', publish_at = $2, updated_at = now() WHERE id = $1", [id, input.publishAt]);
          return { id, status: "scheduled", publishAt: input.publishAt };
        },
      });

      app.post("/v1/jobs/:id/approve", {
        schema: { tags: ["jobs"], summary: "Approve a staff-submitted vacancy" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "jobs.publish");
          const row = await loadJob((req.params as any).id);
          if (!row) throw notFound("Job not found");
          if (row.organisation_id !== principal.organisationId) throw forbidden("Not your job");
          const roles = principal.roles ?? [];
          if (!roles.includes("employer_owner") && !roles.includes("employer_admin")) throw forbidden("Only an owner or admin can approve");
          await db.query("UPDATE jobs.jobs SET approval_status = 'approved', approved_by = $2, approved_at = now(), updated_at = now() WHERE id = $1", [row.id, principal.userId]);
          await emitEvent(db, SCHEMA, SCHEMA, { type: "job.approved", aggregateType: "job", aggregateId: row.id, payload: { jobId: row.id, organisationId: row.organisation_id } });
          return { id: row.id, approvalStatus: "approved" };
        },
      });

      app.post("/v1/jobs/:id/clone", {
        schema: { tags: ["jobs"], summary: "Clone a vacancy as a draft" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "jobs.write");
          const rows = await db.query<any>("SELECT * FROM jobs.jobs WHERE id = $1", [(req.params as any).id]);
          const row = rows[0];
          if (!row) throw notFound("Job not found");
          if (row.organisation_id !== principal.organisationId) throw forbidden("Not your job");
          const id = newId("job");
          const slug = slugify(row.title) + "-" + shortCode(6).toLowerCase() + "-copy";
          const clone: any = { ...row, id, slug, status: "draft", approval_status: "approved", publish_at: null, published_at: null, duplicate_hash: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
          for (const key of Object.keys(clone)) if (clone[key] instanceof Date) clone[key] = clone[key].toISOString();
          const keys = Object.keys(clone);
          await db.query("INSERT INTO jobs.jobs (" + keys.join(",") + ") VALUES (" + keys.map((_, index) => "$" + (index + 1)).join(",") + ")", keys.map((key) => clone[key]));
          reply.code(201);
          return { id, slug, status: "draft" };
        },
      });

      app.post("/v1/jobs/:id/renew", {
        schema: { tags: ["jobs"], summary: "Extend a vacancy closing date" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "jobs.write");
          const row = await loadJob((req.params as any).id);
          if (!row) throw notFound("Job not found");
          if (row.organisation_id !== principal.organisationId) throw forbidden("Not your job");
          const days = Number((req.body as any)?.days ?? 30);
          if (!Number.isInteger(days) || days < 1 || days > 365) throw badRequest("days must be 1–365");
          const base = row.closes_at && new Date(row.closes_at) > new Date() ? new Date(row.closes_at) : new Date();
          const closesAt = new Date(base.getTime() + days * 86_400_000).toISOString();
          await db.query("UPDATE jobs.jobs SET closes_at = $2, status = CASE WHEN status = 'expired' THEN 'published' ELSE status END, updated_at = now() WHERE id = $1", [row.id, closesAt]);
          return { id: row.id, closesAt };
        },
      });

      app.put("/v1/jobs/:id", {
        schema: { tags: ["jobs"], summary: "Edit a vacancy" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "jobs.write");
          const row = await loadJob((req.params as any).id);
          if (!row) throw notFound("Job not found");
          if (row.organisation_id !== principal.organisationId) throw forbidden("Not your job");
          const input = parse(UpdateJobInput, req.body);
          const mapping: Array<[string, string]> = [["title","title"],["summary","summary"],["description","description"],["employmentType","employment_type"],["arrangement","arrangement"],["experienceLevel","experience_level"],["salaryMin","salary_min"],["salaryMax","salary_max"],["currency","currency"],["salaryPeriod","salary_period"],["salaryVisible","salary_visible"],["industry","industry"],["occupation","occupation"],["closesAt","closes_at"]];
          const sets: string[] = []; const values: unknown[] = [row.id];
          for (const [field, column] of mapping) { if ((input as any)[field] !== undefined) { values.push((input as any)[field]); sets.push(column + " = $" + values.length); } }
          if (sets.length === 0) return { id: row.id, updated: false };
          await db.query("UPDATE jobs.jobs SET " + sets.join(", ") + ", updated_at = now() WHERE id = $1", values);
          await audit(db, SCHEMA, { actorId: principal.userId, action: "job.edited", resourceType: "job", resourceId: row.id, requestId: req.id });
          return { id: row.id, updated: true };
        },
      });

      app.get("/v1/jobs/feed.xml", {
        schema: { tags: ["jobs"], summary: "RSS distribution feed", security: [] },
        handler: async (req, reply) => {
          const q = req.query as { country?: string; limit?: string };
          const limit = Math.min(Number(q.limit) || 50, 200);
          const rows = await db.query<any>(
            "SELECT j.id, j.title, j.summary, j.description, j.published_at, j.closes_at, j.currency, j.salary_min, j.salary_max, l.country, l.city " +
              "FROM jobs.jobs j JOIN jobs.job_locations l ON l.job_id = j.id " +
              "WHERE j.status = 'published' AND ($1::text IS NULL OR l.country = $1) ORDER BY j.published_at DESC LIMIT $2",
            [q.country?.toUpperCase() ?? null, limit],
          );
          const escape = (value: unknown) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
          const base = optionalEnv("PUBLIC_WEB_URL") ?? "https://jobs.dexxabyte.com";
          const items = rows.map((row) => "<item><title>" + escape(row.title) + "</title><link>" + escape(base + "/jobs/" + row.id) + "</link><description>" + escape(row.summary ?? String(row.description).slice(0, 300)) + "</description><pubDate>" + new Date(row.published_at ?? Date.now()).toUTCString() + "</pubDate><guid>" + escape(row.id) + "</guid><category>" + escape(row.city ?? row.country ?? "") + "</category></item>").join("");
          reply.header("content-type", "application/rss+xml; charset=utf-8");
          return reply.send('<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Dexxa Jobs</title><link>' + escape(base + "/jobs") + "</link><description>Verified vacancies</description>" + items + "</channel></rss>");
        },
      });

      app.put("/v1/jobs/:id/translations/:locale", {
        schema: { tags: ["jobs"], summary: "Add or update a vacancy translation" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "jobs.write");
          const { id, locale } = req.params as { id: string; locale: string };
          const row = await loadJob(id);
          if (!row) throw notFound("Job not found");
          if (row.organisation_id !== principal.organisationId) throw forbidden("Not your job");
          if (!/^[a-z]{2}(-[A-Z]{2})?$/.test(locale)) throw badRequest("Invalid locale");
          const input = parse(z.object({ title: z.string().min(3).max(160), summary: z.string().max(400).optional(), description: z.string().min(40).max(20000), requirements: z.array(z.string().max(300)).max(30).default([]) }), req.body);
          await db.query(
            "INSERT INTO jobs.job_translations (job_id, locale, title, summary, description, requirements) VALUES ($1,$2,$3,$4,$5,$6::text[]) " +
              "ON CONFLICT (job_id, locale) DO UPDATE SET title = $3, summary = $4, description = $5, requirements = $6::text[], updated_at = now()",
            [id, locale, input.title, input.summary ?? null, input.description, input.requirements],
          );
          return { jobId: id, locale };
        },
      });

      app.get("/v1/jobs/:id/translations", {
        schema: { tags: ["jobs"], summary: "Vacancy translations", security: [] },
        handler: async (req) => ({ translations: await db.query("SELECT locale, title, summary, description, requirements, updated_at FROM jobs.job_translations WHERE job_id = $1", [(req.params as any).id]) }),
      });

      app.post("/v1/jobs/bulk", {
        schema: { tags: ["jobs"], summary: "Bulk-create drafts from structured rows" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "jobs.write");
          if (!principal.organisationId) throw badRequest("Create an organisation first");
          const input = parse(z.object({ jobs: z.array(z.record(z.unknown())).min(1).max(50) }), req.body);
          const created: string[] = [];
          const errors: Array<{ index: number; message: string }> = [];
          const authorization = req.headers.authorization;
          for (let index = 0; index < input.jobs.length; index++) {
            const row = input.jobs[index] ?? {};
            const res = await fetch("http://127.0.0.1:" + PORT + "/v1/jobs", {
              method: "POST",
              headers: { "content-type": "application/json", authorization: authorization ?? "" },
              body: JSON.stringify({ ...row, allowDuplicate: true }),
            });
            const body: any = await res.json().catch(() => ({}));
            if (res.status === 201 && body.job?.id) created.push(body.job.id);
            else errors.push({ index, message: String(body.detail ?? body.message ?? "Failed (" + res.status + ")") });
          }
          reply.code(201);
          return { created: created.length, ids: created, errors };
        },
      });

      app.get("/v1/jobs/templates", {
        schema: { tags: ["jobs"], summary: "Reusable vacancy templates" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          if (!principal.organisationId) return { templates: [] };
          const rows = await db.query("SELECT id, name, created_at FROM jobs.job_templates WHERE organisation_id = $1 ORDER BY created_at DESC", [principal.organisationId]);
          return { templates: rows };
        },
      });

      app.post("/v1/jobs/templates", {
        schema: { tags: ["jobs"], summary: "Save a vacancy as a reusable template" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "jobs.write");
          const input = parse(z.object({ jobId: z.string(), name: z.string().min(2).max(80) }), req.body);
          const rows = await db.query<any>("SELECT * FROM jobs.jobs WHERE id = $1", [input.jobId]);
          const row = rows[0];
          if (!row) throw notFound("Job not found");
          if (row.organisation_id !== principal.organisationId) throw forbidden("Not your job");
          const locations = await db.query<any>("SELECT country, region, city, is_remote, remote_scope FROM jobs.job_locations WHERE job_id = $1", [input.jobId]);
          const skills = await db.query<{ skill: string }>("SELECT skill FROM jobs.job_skills WHERE job_id = $1", [input.jobId]);
          const payload = {
            title: row.title, summary: row.summary, description: row.description,
            employmentType: row.employment_type, arrangement: row.arrangement, experienceLevel: row.experience_level,
            industry: row.industry, occupation: row.occupation,
            salary: row.salary_min || row.salary_max ? { min: row.salary_min, max: row.salary_max, currency: row.currency, period: row.salary_period } : undefined,
            salaryVisible: row.salary_visible, visaSponsorship: row.visa_sponsorship, relocationSupport: row.relocation_support,
            benefits: row.benefits, requirements: row.requirements, responsibilities: row.responsibilities,
            screeningQuestions: row.screening_questions, applicationMode: row.application_mode,
            visibility: row.visibility, skills: skills.map((skill) => skill.skill),
            locations: locations.map((location) => ({ country: location.country, region: location.region, city: location.city, isRemote: location.is_remote, remoteScope: location.remote_scope })),
          };
          const id = newId("tpl");
          await db.query("INSERT INTO jobs.job_templates (id, organisation_id, name, payload, created_by) VALUES ($1,$2,$3,$4::jsonb,$5)",
            [id, principal.organisationId, input.name, JSON.stringify(payload), principal.userId]);
          reply.code(201);
          return { id, name: input.name };
        },
      });

      app.post("/v1/jobs/templates/:id/use", {
        schema: { tags: ["jobs"], summary: "Create a draft from a template" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "jobs.write");
          const rows = await db.query<any>("SELECT * FROM jobs.job_templates WHERE id = $1 AND organisation_id = $2", [(req.params as any).id, principal.organisationId]);
          const template = rows[0];
          if (!template) throw notFound("Template not found");
          const overrides = parse(z.object({ title: z.string().min(3).max(160).optional() }), req.body ?? {});
          const res = await fetch("http://127.0.0.1:" + PORT + "/v1/jobs", {
            method: "POST",
            headers: { "content-type": "application/json", authorization: req.headers.authorization ?? "" },
            body: JSON.stringify({ ...JSON.parse(JSON.stringify(template.payload ?? {}, (_key, value) => value === null ? undefined : value)), ...(overrides.title ? { title: overrides.title } : {}), allowDuplicate: true }),
          });
          const body: any = await res.json().catch(() => ({}));
          if (res.status !== 201) { reply.code(res.status); return body; }
          reply.code(201);
          return body;
        },
      });

      app.get("/v1/jobs/:id/questions", {
        schema: { tags: ["jobs"], summary: "Public questions and answers for a vacancy", security: [] },
        handler: async (req) => {
          const rows = await db.query("SELECT id, question, answer, answered_at, created_at FROM jobs.job_questions WHERE job_id = $1 AND answer IS NOT NULL ORDER BY answered_at DESC LIMIT 100", [(req.params as any).id]);
          return { questions: rows };
        },
      });

      app.post("/v1/jobs/:id/questions", {
        schema: { tags: ["jobs"], summary: "Ask the employer a question" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ question: z.string().min(5).max(500) }), req.body);
          const jobs = await db.query<any>("SELECT id FROM jobs.jobs WHERE id = $1", [(req.params as any).id]);
          if (!jobs[0]) throw notFound("Job not found");
          const id = newId("q");
          await db.query("INSERT INTO jobs.job_questions (id, job_id, user_id, question) VALUES ($1,$2,$3,$4)", [id, jobs[0].id, principal.userId, input.question]);
          reply.code(201);
          return { id };
        },
      });

      app.post("/v1/jobs/:id/questions/:questionId/answer", {
        schema: { tags: ["jobs"], summary: "Answer a candidate question (employer)" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "jobs.write");
          const input = parse(z.object({ answer: z.string().min(2).max(2000) }), req.body);
          const jobs = await db.query<any>("SELECT id, organisation_id FROM jobs.jobs WHERE id = $1", [(req.params as any).id]);
          if (!jobs[0]) throw notFound("Job not found");
          if (jobs[0].organisation_id !== principal.organisationId) throw forbidden("Not your job");
          const result = await db.query<any>("UPDATE jobs.job_questions SET answer = $2, answered_by = $3, answered_at = now() WHERE id = $1 AND job_id = $4 RETURNING id",
            [(req.params as any).questionId, input.answer, principal.userId, jobs[0].id]);
          if (!result[0]) throw notFound("Question not found");
          return { answered: true, id: result[0].id };
        },
      });

      app.get("/v1/org/questions", {
        schema: { tags: ["jobs"], summary: "Questions on my organisation's vacancies" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "jobs.read");
          const rows = await db.query(
            "SELECT q.id, q.job_id, j.title AS job_title, q.question, q.answer, q.created_at FROM jobs.job_questions q " +
              "JOIN jobs.jobs j ON j.id = q.job_id WHERE j.organisation_id = $1 ORDER BY q.created_at DESC LIMIT 100",
            [principal.organisationId],
          );
          return { questions: rows };
        },
      });

      app.post("/v1/jobs/:id/report", {
        schema: { tags: ["jobs"], summary: "Report a suspicious or misleading vacancy" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ reason: z.enum(["misleading", "discrimination", "fraud", "duplicate", "other"]), details: z.string().max(1000).optional() }), req.body);
          const rows = await db.query<any>("SELECT id FROM jobs.jobs WHERE id = $1", [(req.params as any).id]);
          if (!rows[0]) throw notFound("Job not found");
          await db.query("INSERT INTO jobs.job_reports (id, job_id, user_id, reason, details) VALUES ($1,$2,$3,$4,$5)",
            [newId("rep"), rows[0].id, principal.userId, input.reason, input.details ?? null]);
          reply.code(201);
          return { reported: true };
        },
      });

      app.post("/v1/jobs/:id/publish", {
        schema: { tags: ["jobs"], summary: "Publish a job to the marketplace" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "jobs.publish");
          const { id } = req.params as { id: string };
          const row = await loadJob(id);
          if (!row) throw notFound("Job not found");
          if (row.organisation_id !== principal.organisationId) throw forbidden("You can only publish your own jobs");
          if (row.approval_status === "pending") throw conflict("This vacancy is awaiting owner approval");
          if (row.status === "published") throw conflict("Job is already published");
          if (row.status === "closed" || row.status === "expired") throw badRequest("This job can no longer be published");

          const missing: Array<{ path: string; message: string }> = [];
          if (!row.description || row.description.length < 40) missing.push({ path: "description", message: "Describe the role in at least 40 characters" });
          const locationCount = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM jobs.job_locations WHERE job_id = $1", [id]);
          if ((locationCount[0]?.n ?? 0) === 0) missing.push({ path: "locations", message: "At least one location is required" });
          if (missing.length > 0) throw validationFailed(missing);

          const company = await companyFor(row.organisation_id);
          const locations = await jobLocations(id);
          const skills = await jobSkills(id);

          await db.transaction(async (tx) => {
            await tx.query("UPDATE jobs.jobs SET status = 'published', published_at = now(), updated_at = now() WHERE id = $1", [id]);
            const fresh = await tx.query<any>("SELECT * FROM jobs.jobs WHERE id = $1", [id]);
            const translations = await tx.query<any>("SELECT locale, title, summary, description, requirements FROM jobs.job_translations WHERE job_id = $1", [id]);
            await emitEvent(tx, SCHEMA, SCHEMA, {
              type: "job.published", aggregateType: "job", aggregateId: id, tenantId: principal.tenantId,
              traceId: req.id, payload: { ...snapshot(fresh[0], company, locations, skills), translations: Object.fromEntries(translations.map((row: any) => [row.locale, row])) },
            });
          });

          await audit(db, SCHEMA, {
            actorId: principal.userId, tenantId: principal.tenantId, action: "job.published",
            resourceType: "job", resourceId: id, requestId: req.id,
          });
          return { status: "published" };
        },
      });

      app.post("/v1/jobs/:id/pause", {
        schema: { tags: ["jobs"], summary: "Pause a published job" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "jobs.publish");
          const { id } = req.params as { id: string };
          const row = await loadJob(id);
          if (!row) throw notFound("Job not found");
          if (row.organisation_id !== principal.organisationId) throw forbidden("Not your job");
          await db.transaction(async (tx) => {
            await tx.query("UPDATE jobs.jobs SET status = 'paused', updated_at = now() WHERE id = $1", [id]);
            await emitEvent(tx, SCHEMA, SCHEMA, {
              type: "job.updated", aggregateType: "job", aggregateId: id, tenantId: principal.tenantId,
              payload: { ...snapshot(row, await companyFor(row.organisation_id), await jobLocations(id), await jobSkills(id)), status: "paused" },
            });
          });
          return { status: "paused" };
        },
      });

      app.post("/v1/jobs/:id/close", {
        schema: { tags: ["jobs"], summary: "Close a job permanently" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "jobs.publish");
          const { id } = req.params as { id: string };
          const row = await loadJob(id);
          if (!row) throw notFound("Job not found");
          if (row.organisation_id !== principal.organisationId) throw forbidden("Not your job");
          await db.transaction(async (tx) => {
            await tx.query("UPDATE jobs.jobs SET status = 'closed', updated_at = now() WHERE id = $1", [id]);
            await emitEvent(tx, SCHEMA, SCHEMA, {
              type: "job.closed", aggregateType: "job", aggregateId: id, tenantId: principal.tenantId,
              payload: { jobId: id, organisationId: row.organisation_id },
            });
          });
          return { status: "closed" };
        },
      });
    },
  });

  // Vacancy expiry — deterministic, runs in-process, survives restarts.
  const expiryTimer = setInterval(async () => {
    if (!backgroundWorkersEnabled()) return;
    try {
      const expired = await db.query<any>(
        "UPDATE jobs.jobs SET status = 'expired', updated_at = now() " +
          "WHERE status = 'published' AND closes_at IS NOT NULL AND closes_at < now() RETURNING id, organisation_id, tenant_id",
      );
      for (const row of expired) {
        await db.transaction(async (tx) => {
          await emitEvent(tx, SCHEMA, SCHEMA, {
            type: "job.expired", aggregateType: "job", aggregateId: row.id, tenantId: row.tenant_id,
            payload: { jobId: row.id, organisationId: row.organisation_id },
          });
        });
        log.info({ jobId: row.id }, "job expired");
      }
    } catch (err) {
      log.error({ err }, "expiry sweep failed");
    }
  }, 60_000);
  expiryTimer.unref();

  const publishTimer = setInterval(async () => {
    if (!backgroundWorkersEnabled()) return;
    try {
      const due = await db.query<any>("SELECT * FROM jobs.jobs WHERE status = 'scheduled' AND approval_status = 'approved' AND publish_at IS NOT NULL AND publish_at <= now() LIMIT 20");
      for (const row of due) {
        await db.transaction(async (tx) => {
          await tx.query("UPDATE jobs.jobs SET status = 'published', published_at = now(), updated_at = now() WHERE id = $1", [row.id]);
          await emitEvent(tx, SCHEMA, SCHEMA, { type: "job.published", aggregateType: "job", aggregateId: row.id, payload: { jobId: row.id, organisationId: row.organisation_id, scheduled: true } });
        });
      }
    } catch (err) { log.error({ err }, "scheduled publish sweep failed"); }
  }, 15_000);
  publishTimer.unref();

  service.app.log.info("jobs ready");
}

main().catch((err) => { log.error({ err }, "jobs failed to start"); process.exit(1); });
