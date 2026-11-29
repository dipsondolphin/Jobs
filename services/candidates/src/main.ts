import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";
import {
  audit, authHelpers, createDatabase, createService, createTokenVerifier, createLocalStorage,
  emitEvent, envInt, loadDotEnv, newId, notFound, optionalEnv, parse, registerInbox,
  requirePermission, runMigrations, sharedTablesSQL, slugify, shortCode, startOutboxPublisher,
  createLogger, forbidden, badRequest,
} from "@dexxa/kernel";

loadDotEnv();
const log = createLogger("candidates");
const PORT = envInt("CANDIDATES_PORT", 4005);
const SCHEMA = "candidates";
const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "migrations");

const ProfileInput = z.object({
  headline: z.string().max(160).optional(),
  summary: z.string().max(4000).optional(),
  phone: z.string().max(30).optional(),
  country: z.string().length(2).optional(),
  city: z.string().max(120).optional(),
  visibility: z.enum(["public", "recruiters", "private"]).optional(),
  openToWork: z.boolean().optional(),
  remotePreference: z.enum(["remote", "hybrid", "onsite", "flexible"]).optional(),
  salaryMin: z.number().int().nonnegative().optional(),
  salaryMax: z.number().int().nonnegative().optional(),
  currency: z.string().length(3).optional(),
  salaryPeriod: z.enum(["hour", "day", "week", "month", "year"]).optional(),
  noticePeriodDays: z.number().int().min(0).max(365).optional(),
  availableFrom: z.string().optional(),
});

const ExperienceInput = z.object({
  title: z.string().min(2).max(160),
  company: z.string().min(2).max(160),
  location: z.string().max(160).optional(),
  startDate: z.string(),
  endDate: z.string().optional(),
  isCurrent: z.boolean().default(false),
  description: z.string().max(4000).optional(),
});

const EducationInput = z.object({
  institution: z.string().min(2).max(200),
  institutionId: z.string().optional(),
  qualification: z.string().min(2).max(120),
  fieldOfStudy: z.string().max(160).optional(),
  startYear: z.number().int().min(1950).max(2100).optional(),
  endYear: z.number().int().min(1950).max(2100).optional(),
  grade: z.string().max(40).optional(),
});

const SkillInput = z.object({
  skill: z.string().min(1).max(60),
  level: z.enum(["beginner", "intermediate", "advanced", "expert"]).default("intermediate"),
  years: z.number().int().min(0).max(60).optional(),
});

const DocumentInput = z.object({
  kind: z.enum(["resume", "certificate", "portfolio", "cover_letter"]).default("resume"),
  filename: z.string().min(3).max(200),
  contentType: z.enum([
    "application/pdf", "image/png", "image/jpeg",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ]),
  dataBase64: z.string().min(20),
});

const COMPLETENESS_RULES = [
  { key: "headline", weight: 10 },
  { key: "summary", weight: 15 },
  { key: "experience", weight: 20 },
  { key: "education", weight: 15 },
  { key: "skills", weight: 15 },
  { key: "location", weight: 10 },
  { key: "salary", weight: 10 },
  { key: "document", weight: 5 },
] as const;

async function main() {
  const db = await createDatabase({ service: SCHEMA, dataDir: path.resolve("var/data/candidates") });
  await runMigrations(db, migrationsDir, SCHEMA);
  await db.exec(sharedTablesSQL(SCHEMA));
  const storage = createLocalStorage(path.resolve("var/storage"));

  const issuer = optionalEnv("JWT_ISSUER") ?? "http://127.0.0.1:4001";
  const identityUrl = optionalEnv("IDENTITY_URL") ?? "http://127.0.0.1:4001";
  const internalSecret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
  const busUrl = optionalEnv("BUS_URL") ?? "http://127.0.0.1:4011";
  const verifier = createTokenVerifier({ issuer, jwksUrl: identityUrl + "/.well-known/jwks.json" });
  const publisher = startOutboxPublisher({ db, schema: SCHEMA, service: SCHEMA, busUrl, secret: internalSecret });

  async function ensureProfile(userId: string, email: string) {
    const existing = await db.query<any>("SELECT * FROM candidates.profiles WHERE user_id = $1", [userId]);
    if (existing[0]) return existing[0];
    const slug = slugify(email.split("@")[0] ?? "candidate") + "-" + shortCode(5).toLowerCase();
    await db.query("INSERT INTO candidates.profiles (user_id, slug) VALUES ($1,$2) ON CONFLICT DO NOTHING", [userId, slug]);
    const rows = await db.query<any>("SELECT * FROM candidates.profiles WHERE user_id = $1", [userId]);
    return rows[0];
  }

  async function computeCompleteness(userId: string) {
    const profile = (await db.query<any>("SELECT * FROM candidates.profiles WHERE user_id = $1", [userId]))[0];
    if (!profile) return { score: 0, missing: COMPLETENESS_RULES.map((r) => r.key) };
    const [exp, edu, skills, docs] = await Promise.all([
      db.query<{ n: number }>("SELECT count(*)::int AS n FROM candidates.experiences WHERE user_id = $1", [userId]),
      db.query<{ n: number }>("SELECT count(*)::int AS n FROM candidates.educations WHERE user_id = $1", [userId]),
      db.query<{ n: number }>("SELECT count(*)::int AS n FROM candidates.skills WHERE user_id = $1", [userId]),
      db.query<{ n: number }>("SELECT count(*)::int AS n FROM candidates.documents WHERE user_id = $1", [userId]),
    ]);
    const satisfied: Record<string, boolean> = {
      headline: Boolean(profile.headline),
      summary: Boolean(profile.summary && profile.summary.length > 40),
      experience: (exp[0]?.n ?? 0) > 0,
      education: (edu[0]?.n ?? 0) > 0,
      skills: (skills[0]?.n ?? 0) >= 3,
      location: Boolean(profile.country),
      salary: profile.salary_min != null,
      document: (docs[0]?.n ?? 0) > 0,
    };
    let score = 0;
    const missing: string[] = [];
    for (const rule of COMPLETENESS_RULES) {
      if (satisfied[rule.key]) score += rule.weight;
      else missing.push(rule.key);
    }
    return { score, missing };
  }

  async function refreshCompleteness(userId: string) {
    const { score, missing } = await computeCompleteness(userId);
    await db.query("UPDATE candidates.profiles SET completeness = $2, updated_at = now() WHERE user_id = $1", [userId, score]);
    if (score >= 80) {
      const existing = await db.query<any>(
        "SELECT id FROM candidates.outbox_events WHERE type = 'candidate.profile.completed' AND aggregate_id = $1", [userId],
      );
      if (existing.length === 0) {
        await db.transaction(async (tx) => {
          await emitEvent(tx, SCHEMA, SCHEMA, {
            type: "candidate.profile.completed", aggregateType: "candidate", aggregateId: userId,
            payload: { userId, completeness: score },
          });
        });
      }
    }
    return { score, missing };
  }

  const service = await createService({
    name: "candidates",
    version: "1.0.0",
    port: PORT,
    description: "Candidate profiles, experience, education, skills, documents and discoverability.",
    checks: [{ name: "database", check: () => db.ping() }],
    onShutdown: async () => { publisher.stop(); await db.close(); },
    register: async (app) => {
      const helpers = authHelpers(verifier);

      registerInbox(app, {
        db, schema: SCHEMA, secret: internalSecret, service: SCHEMA,
        handlers: {
          "user.registered": async (evt) => {
            const kind = evt.payload.kind as string;
            if (kind !== "candidate" && kind !== "student") return;
            await ensureProfile(evt.payload.userId as string, evt.payload.email as string);
          },
        },
      });

      app.get("/v1/candidates/me", {
        schema: { tags: ["candidates"], summary: "My candidate profile" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const profile = await ensureProfile(principal.userId, principal.email);
          const [experiences, educations, skills, documents, preferences] = await Promise.all([
            db.query("SELECT * FROM candidates.experiences WHERE user_id = $1 ORDER BY is_current DESC, start_date DESC", [principal.userId]),
            db.query("SELECT * FROM candidates.educations WHERE user_id = $1 ORDER BY end_year DESC NULLS LAST", [principal.userId]),
            db.query("SELECT skill, level, years FROM candidates.skills WHERE user_id = $1 ORDER BY skill", [principal.userId]),
            db.query("SELECT id, kind, filename, storage_key, content_type, size, is_primary, created_at FROM candidates.documents WHERE user_id = $1 ORDER BY created_at DESC", [principal.userId]),
            db.query("SELECT data FROM candidates.preferences WHERE user_id = $1", [principal.userId]),
          ]);
          const completeness = await computeCompleteness(principal.userId);
          return { profile, experiences, educations, skills, documents, preferences: preferences[0]?.data ?? {}, completeness };
        },
      });

      app.put("/v1/candidates/me", {
        schema: { tags: ["candidates"], summary: "Update my candidate profile" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          await ensureProfile(principal.userId, principal.email);
          const input = parse(ProfileInput, req.body);
          await db.query(
            "UPDATE candidates.profiles SET headline = COALESCE($2, headline), summary = COALESCE($3, summary), " +
              "phone = COALESCE($4, phone), country = COALESCE($5, country), city = COALESCE($6, city), " +
              "visibility = COALESCE($7, visibility), open_to_work = COALESCE($8, open_to_work), " +
              "remote_preference = COALESCE($9, remote_preference), salary_min = COALESCE($10, salary_min), " +
              "salary_max = COALESCE($11, salary_max), currency = COALESCE($12, currency), " +
              "salary_period = COALESCE($13, salary_period), notice_period_days = COALESCE($14, notice_period_days), " +
              "available_from = COALESCE($15::date, available_from), updated_at = now() WHERE user_id = $1",
            [principal.userId, input.headline ?? null, input.summary ?? null, input.phone ?? null,
             input.country ?? null, input.city ?? null, input.visibility ?? null, input.openToWork ?? null,
             input.remotePreference ?? null, input.salaryMin ?? null, input.salaryMax ?? null,
             input.currency ?? null, input.salaryPeriod ?? null, input.noticePeriodDays ?? null,
             input.availableFrom ?? null],
          );
          const completeness = await refreshCompleteness(principal.userId);
          await audit(db, SCHEMA, {
            actorId: principal.userId, action: "candidate.profile_updated", resourceType: "candidate",
            resourceId: principal.userId, requestId: req.id,
          });
          return { ok: true, completeness };
        },
      });

      app.post("/v1/candidates/me/experiences", {
        schema: { tags: ["candidates"], summary: "Add work experience" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          await ensureProfile(principal.userId, principal.email);
          const input = parse(ExperienceInput, req.body);
          const id = newId("exp");
          await db.query(
            "INSERT INTO candidates.experiences (id, user_id, title, company, location, start_date, end_date, is_current, description) " +
              "VALUES ($1,$2,$3,$4,$5,$6::date,$7::date,$8,$9)",
            [id, principal.userId, input.title, input.company, input.location ?? null, input.startDate,
             input.endDate ?? null, input.isCurrent, input.description ?? null],
          );
          const completeness = await refreshCompleteness(principal.userId);
          reply.code(201);
          return { id, completeness };
        },
      });

      app.delete("/v1/candidates/me/experiences/:id", {
        schema: { tags: ["candidates"], summary: "Remove work experience" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const { id } = req.params as { id: string };
          await db.query("DELETE FROM candidates.experiences WHERE id = $1 AND user_id = $2", [id, principal.userId]);
          return { ok: true, completeness: await refreshCompleteness(principal.userId) };
        },
      });

      app.post("/v1/candidates/me/educations", {
        schema: { tags: ["candidates"], summary: "Add education" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          await ensureProfile(principal.userId, principal.email);
          const input = parse(EducationInput, req.body);
          const id = newId("edu");
          await db.query(
            "INSERT INTO candidates.educations (id, user_id, institution, institution_id, qualification, field_of_study, " +
              "start_year, end_year, grade) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
            [id, principal.userId, input.institution, input.institutionId ?? null, input.qualification,
             input.fieldOfStudy ?? null, input.startYear ?? null, input.endYear ?? null, input.grade ?? null],
          );
          reply.code(201);
          return { id, completeness: await refreshCompleteness(principal.userId) };
        },
      });

      app.post("/v1/candidates/me/skills", {
        schema: { tags: ["candidates"], summary: "Add or update a skill" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          await ensureProfile(principal.userId, principal.email);
          const input = parse(SkillInput, req.body);
          await db.query(
            "INSERT INTO candidates.skills (user_id, skill, level, years) VALUES ($1,$2,$3,$4) " +
              "ON CONFLICT (user_id, skill) DO UPDATE SET level = $3, years = $4",
            [principal.userId, input.skill, input.level, input.years ?? null],
          );
          return { ok: true, completeness: await refreshCompleteness(principal.userId) };
        },
      });

      app.delete("/v1/candidates/me/skills/:skill", {
        schema: { tags: ["candidates"], summary: "Remove a skill" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const { skill } = req.params as { skill: string };
          await db.query("DELETE FROM candidates.skills WHERE user_id = $1 AND skill = $2", [principal.userId, skill]);
          return { ok: true, completeness: await refreshCompleteness(principal.userId) };
        },
      });

      app.post("/v1/candidates/me/documents", {
        schema: { tags: ["candidates"], summary: "Upload a CV or certificate (base64, max 5 MB)" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          await ensureProfile(principal.userId, principal.email);
          const input = parse(DocumentInput, req.body);
          const buffer = Buffer.from(input.dataBase64, "base64");
          const stored = await storage.put({
            ownerId: principal.userId, category: "candidates", filename: input.filename,
            contentType: input.contentType, data: buffer,
          });
          const id = newId("doc");
          const existing = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM candidates.documents WHERE user_id = $1 AND kind = 'resume'", [principal.userId]);
          const isPrimary = (existing[0]?.n ?? 0) === 0 && input.kind === "resume";
          await db.query(
            "INSERT INTO candidates.documents (id, user_id, kind, filename, storage_key, content_type, size, checksum, is_primary) " +
              "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
            [id, principal.userId, input.kind, input.filename, stored.key, stored.contentType,
             stored.size, stored.checksum, isPrimary],
          );
          await audit(db, SCHEMA, {
            actorId: principal.userId, action: "candidate.document_uploaded", resourceType: "document",
            resourceId: id, requestId: req.id, metadata: { kind: input.kind, size: stored.size },
          });
          reply.code(201);
          return { id, url: stored.url, completeness: await refreshCompleteness(principal.userId) };
        },
      });

      app.get("/v1/internal/candidates/:userId", {
        schema: { tags: ["internal"], summary: "Candidate summary for the ATS (internal)", hide: true },
        handler: async (req) => {
          const secret = req.headers["x-internal-secret"];
          if (typeof secret !== "string" || secret !== internalSecret) throw forbidden("Invalid internal credential");
          const { userId } = req.params as { userId: string };
          const rows = await db.query<any>(
            "SELECT user_id, slug, headline, summary, country, city, visibility, completeness FROM candidates.profiles WHERE user_id = $1", [userId],
          );
          const skills = await db.query<{ skill: string; level: string }>(
            "SELECT skill, level FROM candidates.skills WHERE user_id = $1 ORDER BY skill LIMIT 30", [userId],
          );
          return { profile: rows[0] ?? null, skills };
        },
      });

      app.get("/v1/candidates/:slug", {
        schema: { tags: ["candidates"], summary: "Public candidate profile by slug", security: [] },
        handler: async (req) => {
          const { slug } = req.params as { slug: string };
          const rows = await db.query<any>(
            "SELECT user_id, slug, headline, summary, country, city, visibility, completeness, updated_at " +
              "FROM candidates.profiles WHERE slug = $1 AND visibility = 'public' AND open_to_work = true", [slug],
          );
          const profile = rows[0];
          if (!profile) throw notFound("Profile not found or not public");
          const [experiences, educations, skills] = await Promise.all([
            db.query("SELECT title, company, location, start_date, end_date, is_current, description FROM candidates.experiences WHERE user_id = $1 ORDER BY start_date DESC", [profile.user_id]),
            db.query("SELECT institution, qualification, field_of_study, start_year, end_year FROM candidates.educations WHERE user_id = $1", [profile.user_id]),
            db.query("SELECT skill, level FROM candidates.skills WHERE user_id = $1", [profile.user_id]),
          ]);
          return { profile: { ...profile, user_id: undefined }, experiences, educations, skills };
        },
      });

      app.get("/v1/candidates", {
        schema: { tags: ["candidates"], summary: "Talent search for authorised recruiters" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "candidates.search");
          const q = req.query as { skill?: string; country?: string; q?: string; limit?: string };
          const limit = Math.min(Number(q.limit) || 20, 50);
          const rows = await db.query<any>(
            "SELECT p.slug, p.headline, p.summary, p.country, p.city, p.completeness, " +
              "array_agg(s.skill) FILTER (WHERE s.skill IS NOT NULL) AS skills " +
              "FROM candidates.profiles p LEFT JOIN candidates.skills s ON s.user_id = p.user_id " +
              "WHERE p.visibility <> 'private' AND p.open_to_work = true " +
              "AND ($1::text IS NULL OR p.country = $1) AND ($2::text IS NULL OR p.headline ILIKE '%' || $2 || '%' OR p.summary ILIKE '%' || $2 || '%') " +
              "AND ($3::text IS NULL OR EXISTS (SELECT 1 FROM candidates.skills s2 WHERE s2.user_id = p.user_id AND lower(s2.skill) = lower($3))) " +
              "GROUP BY p.user_id ORDER BY p.completeness DESC LIMIT $4",
            [q.country ?? null, q.q ?? null, q.skill ?? null, limit],
          );
          return { candidates: rows };
        },
      });
    },
  });
  service.app.log.info("candidates ready");
}

main().catch((err) => { log.error({ err }, "candidates failed to start"); process.exit(1); });
