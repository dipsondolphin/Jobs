import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";
import {
  audit, authHelpers, createDatabase, createService, createTokenVerifier, createLocalStorage,
  emitEvent, envInt, loadDotEnv, newId, notFound, optionalEnv, parse, registerInbox,
  requirePermission, runMigrations, sharedTablesSQL, slugify, shortCode, startOutboxPublisher, hashPassword, verifyPassword, randomToken,
  createLogger, forbidden, badRequest,
} from "@dexxa/kernel";

loadDotEnv();
const log = createLogger("candidates");
const PORT = envInt("CANDIDATES_PORT", 4005);
import { buildCvPdf, type CvLine } from "./pdf.ts";
import { buildDocx } from "./docx.ts";
import { signStorageUrl, verifyStorageUrl } from "@dexxa/kernel";
import { detectSections, extractSkills, extractText, summarise } from "./parse.ts";
import QRCode from "qrcode";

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
  fullName: z.string().max(120).optional(),
  photoUrl: z.string().url().max(500).optional(),
  githubUrl: z.string().url().max(300).optional(),
  linkedinUrl: z.string().url().max(300).optional(),
  websiteUrl: z.string().url().max(300).optional(),
  workAuthorisation: z.string().max(120).optional(),
  visaSponsorshipRequired: z.boolean().optional(),
  relocationPreference: z.enum(["yes", "no", "maybe"]).optional(),
  preferredLocations: z.array(z.string().max(120)).max(10).optional(),
  preferredIndustries: z.array(z.string().max(80)).max(10).optional(),
  languages: z.array(z.object({
    name: z.string().max(60),
    level: z.enum(["basic", "conversational", "professional", "fluent", "native"]),
  })).max(10).optional(),
  indexingAllowed: z.boolean().optional(),
  confidentialMode: z.boolean().optional(),
  coverUrl: z.string().url().max(500).optional(),
  photoVisibility: z.enum(["public", "recruiters", "private"]).optional(),
  interests: z.array(z.string().max(80)).max(15).optional(),
  preferredEmployers: z.array(z.string().max(120)).max(15).optional(),
  preferredHours: z.string().max(120).optional(),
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

  async function ensureProfile(userId: string, email: string, fullName?: string | null) {
    const existing = await db.query<any>("SELECT * FROM candidates.profiles WHERE user_id = $1", [userId]);
    if (existing[0]) {
      if (fullName && !existing[0].full_name) {
        await db.query("UPDATE candidates.profiles SET full_name = $2 WHERE user_id = $1", [userId, fullName]);
        existing[0].full_name = fullName;
      }
      return existing[0];
    }
    const slug = slugify(email.split("@")[0] ?? "candidate") + "-" + shortCode(5).toLowerCase();
    await db.query("INSERT INTO candidates.profiles (user_id, slug, full_name) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [userId, slug, fullName ?? null]);
    const rows = await db.query<any>("SELECT * FROM candidates.profiles WHERE user_id = $1", [userId]);
    if (rows[0] && fullName && !rows[0].full_name) {
      await db.query("UPDATE candidates.profiles SET full_name = $2 WHERE user_id = $1", [userId, fullName]);
      rows[0].full_name = fullName;
    }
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
            await ensureProfile(evt.payload.userId as string, evt.payload.email as string, evt.payload.fullName as string);
          },
        },
      });

      app.get("/v1/candidates/me", {
        schema: { tags: ["candidates"], summary: "My candidate profile" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const profile = await ensureProfile(principal.userId, principal.email);
          const [experiences, educations, skills, documents, preferences, certifications, projects, sections, blocked, variants] = await Promise.all([
            db.query("SELECT * FROM candidates.experiences WHERE user_id = $1 ORDER BY is_current DESC, start_date DESC", [principal.userId]),
            db.query("SELECT * FROM candidates.educations WHERE user_id = $1 ORDER BY end_year DESC NULLS LAST", [principal.userId]),
            db.query("SELECT skill, level, years FROM candidates.skills WHERE user_id = $1 ORDER BY skill", [principal.userId]),
            db.query("SELECT id, kind, filename, storage_key, content_type, size, is_primary, created_at FROM candidates.documents WHERE user_id = $1 ORDER BY created_at DESC", [principal.userId]),
            db.query("SELECT data FROM candidates.preferences WHERE user_id = $1", [principal.userId]),
            db.query("SELECT * FROM candidates.certifications WHERE user_id = $1 ORDER BY issued_year DESC NULLS LAST", [principal.userId]),
            db.query("SELECT * FROM candidates.projects WHERE user_id = $1 ORDER BY start_year DESC NULLS LAST", [principal.userId]),
            db.query("SELECT * FROM candidates.profile_sections WHERE user_id = $1 ORDER BY year DESC NULLS LAST, title", [principal.userId]),
            db.query("SELECT organisation_id, name, created_at FROM candidates.blocked_organisations WHERE user_id = $1", [principal.userId]),
            db.query("SELECT id, name, headline, summary, visibility, is_default, created_at FROM candidates.profile_variants WHERE user_id = $1", [principal.userId]),
          ]);
          const completeness = await computeCompleteness(principal.userId);
          return { profile, experiences, educations, skills, documents, preferences: preferences[0]?.data ?? {}, certifications, projects, sections, blockedOrganisations: blocked, variants, completeness };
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
              "available_from = COALESCE($15::date, available_from), " +
              "full_name = COALESCE($16, full_name), photo_url = COALESCE($17, photo_url), " +
              "github_url = COALESCE($18, github_url), linkedin_url = COALESCE($19, linkedin_url), " +
              "website_url = COALESCE($20, website_url), work_authorisation = COALESCE($21, work_authorisation), " +
              "visa_sponsorship_required = COALESCE($22, visa_sponsorship_required), " +
              "relocation_preference = COALESCE($23, relocation_preference), " +
              "preferred_locations = COALESCE($24::text[], preferred_locations), " +
              "preferred_industries = COALESCE($25::text[], preferred_industries), " +
              "languages = COALESCE($26::jsonb, languages), " +
              "indexing_allowed = COALESCE($27, indexing_allowed), confidential_mode = COALESCE($28, confidential_mode), " +
              "cover_url = COALESCE($29, cover_url), photo_visibility = COALESCE($30, photo_visibility), " +
              "interests = COALESCE($31::text[], interests), preferred_employers = COALESCE($32::text[], preferred_employers), " +
              "preferred_hours = COALESCE($33, preferred_hours), " +
              "updated_at = now() WHERE user_id = $1",
            [principal.userId, input.headline ?? null, input.summary ?? null, input.phone ?? null,
             input.country ?? null, input.city ?? null, input.visibility ?? null, input.openToWork ?? null,
             input.remotePreference ?? null, input.salaryMin ?? null, input.salaryMax ?? null,
             input.currency ?? null, input.salaryPeriod ?? null, input.noticePeriodDays ?? null,
             input.availableFrom ?? null, input.fullName ?? null, input.photoUrl ?? null,
             input.githubUrl ?? null, input.linkedinUrl ?? null, input.websiteUrl ?? null,
             input.workAuthorisation ?? null, input.visaSponsorshipRequired ?? null,
             input.relocationPreference ?? null, input.preferredLocations ?? null,
             input.preferredIndustries ?? null, input.languages ? JSON.stringify(input.languages) : null,
             input.indexingAllowed ?? null, input.confidentialMode ?? null,
             input.coverUrl ?? null, input.photoVisibility ?? null, input.interests ?? null,
             input.preferredEmployers ?? null, input.preferredHours ?? null],
          );
          const snapshot = await db.query<any>("SELECT * FROM candidates.profiles WHERE user_id = $1", [principal.userId]);
          if (snapshot[0]) {
            const versionRows = await db.query<{ v: number }>("SELECT coalesce(max(version),0)::int AS v FROM candidates.profile_versions WHERE user_id = $1", [principal.userId]);
            await db.query(
              "INSERT INTO candidates.profile_versions (id, user_id, version, snapshot) VALUES ($1,$2,$3,$4::jsonb)",
              [newId("pv"), principal.userId, (versionRows[0]?.v ?? 0) + 1, JSON.stringify(snapshot[0])],
            );
          }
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

      app.post("/v1/candidates/me/certifications", {
        schema: { tags: ["candidates"], summary: "Add a professional certification" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          await ensureProfile(principal.userId, principal.email);
          const input = parse(z.object({
            name: z.string().min(2).max(160),
            issuer: z.string().max(160).optional(),
            issuedYear: z.number().int().min(1950).max(2100).optional(),
            expiresYear: z.number().int().min(1950).max(2100).optional(),
            credentialUrl: z.string().url().max(400).optional(),
          }), req.body);
          const id = newId("cert");
          await db.query(
            "INSERT INTO candidates.certifications (id, user_id, name, issuer, issued_year, expires_year, credential_url) " +
              "VALUES ($1,$2,$3,$4,$5,$6,$7)",
            [id, principal.userId, input.name, input.issuer ?? null, input.issuedYear ?? null,
             input.expiresYear ?? null, input.credentialUrl ?? null],
          );
          reply.code(201);
          return { id };
        },
      });

      app.delete("/v1/candidates/me/certifications/:id", {
        schema: { tags: ["candidates"], summary: "Remove a certification" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const { id } = req.params as { id: string };
          await db.query("DELETE FROM candidates.certifications WHERE id = $1 AND user_id = $2", [id, principal.userId]);
          return { ok: true };
        },
      });

      app.post("/v1/candidates/me/projects", {
        schema: { tags: ["candidates"], summary: "Add a portfolio project" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          await ensureProfile(principal.userId, principal.email);
          const input = parse(z.object({
            name: z.string().min(2).max(160),
            description: z.string().max(2000).optional(),
            url: z.string().url().max(400).optional(),
            technologies: z.array(z.string().max(60)).max(20).default([]),
            startYear: z.number().int().min(1950).max(2100).optional(),
            endYear: z.number().int().min(1950).max(2100).optional(),
          }), req.body);
          const id = newId("prj");
          await db.query(
            "INSERT INTO candidates.projects (id, user_id, name, description, url, technologies, start_year, end_year) " +
              "VALUES ($1,$2,$3,$4,$5,$6::text[],$7,$8)",
            [id, principal.userId, input.name, input.description ?? null, input.url ?? null,
             input.technologies, input.startYear ?? null, input.endYear ?? null],
          );
          reply.code(201);
          return { id };
        },
      });

      app.delete("/v1/candidates/me/projects/:id", {
        schema: { tags: ["candidates"], summary: "Remove a project" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const { id } = req.params as { id: string };
          await db.query("DELETE FROM candidates.projects WHERE id = $1 AND user_id = $2", [id, principal.userId]);
          return { ok: true };
        },
      });

      app.get("/v1/candidates/me/cv.pdf", {
        schema: { tags: ["candidates"], summary: "Export the profile as an ATS-readable PDF CV" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const profile = await ensureProfile(principal.userId, principal.email, undefined);
          const [experiences, educations, skills, certifications, projects] = await Promise.all([
            db.query<any>("SELECT * FROM candidates.experiences WHERE user_id = $1 ORDER BY is_current DESC, start_date DESC", [principal.userId]),
            db.query<any>("SELECT * FROM candidates.educations WHERE user_id = $1 ORDER BY end_year DESC NULLS LAST", [principal.userId]),
            db.query<{ skill: string; level: string }>("SELECT skill, level FROM candidates.skills WHERE user_id = $1 ORDER BY skill", [principal.userId]),
            db.query<any>("SELECT * FROM candidates.certifications WHERE user_id = $1 ORDER BY issued_year DESC NULLS LAST", [principal.userId]),
            db.query<any>("SELECT * FROM candidates.projects WHERE user_id = $1 ORDER BY start_year DESC NULLS LAST", [principal.userId]),
          ]);

          const month = (value: any) => (value ? new Date(value).toISOString().slice(0, 7) : "");
          const lines: Array<{ text: string; size?: number; bold?: boolean; gap?: number; rule?: boolean }> = [];
          lines.push({ text: profile.full_name ?? principal.email.split("@")[0], size: 20, bold: true, gap: 2 });
          if (profile.headline) lines.push({ text: profile.headline, size: 12, gap: 2 });
          const contact = [profile.city, profile.country, principal.email, profile.phone].filter(Boolean).join("  ·  ");
          if (contact) lines.push({ text: contact, size: 9, gap: 4 });
          if (profile.linkedin_url || profile.github_url || profile.website_url) {
            lines.push({ text: [profile.linkedin_url, profile.github_url, profile.website_url].filter(Boolean).join("  ·  "), size: 9, gap: 4 });
          }
          lines.push({ text: "", rule: true, gap: 8 });

          if (profile.summary) {
            lines.push({ text: "PROFILE", size: 9, bold: true, gap: 3 });
            lines.push({ text: profile.summary, size: 10, gap: 8 });
          }
          if (experiences.length) {
            lines.push({ text: "EXPERIENCE", size: 9, bold: true, gap: 4 });
            for (const experience of experiences) {
              lines.push({ text: experience.title + " — " + experience.company + "  (" + month(experience.start_date) + " – " + (experience.is_current ? "Present" : month(experience.end_date)) + ")", size: 10, bold: true, gap: 1 });
              if (experience.description) lines.push({ text: experience.description, size: 9.5, gap: 5 });
            }
          }
          if (educations.length) {
            lines.push({ text: "EDUCATION", size: 9, bold: true, gap: 4 });
            for (const education of educations) {
              lines.push({ text: education.qualification + ", " + education.institution + (education.end_year ? " (" + education.end_year + ")" : ""), size: 10, gap: 2 });
            }
          }
          if (skills.length) {
            lines.push({ text: "SKILLS", size: 9, bold: true, gap: 3 });
            lines.push({ text: skills.map((row) => row.skill + " (" + row.level + ")").join(", "), size: 9.5, gap: 8 });
          }
          if (certifications.length) {
            lines.push({ text: "CERTIFICATIONS", size: 9, bold: true, gap: 3 });
            for (const certification of certifications) {
              lines.push({ text: certification.name + (certification.issuer ? " — " + certification.issuer : "") + (certification.issued_year ? " (" + certification.issued_year + ")" : ""), size: 9.5, gap: 2 });
            }
          }
          if (projects.length) {
            lines.push({ text: "PROJECTS", size: 9, bold: true, gap: 3 });
            for (const project of projects) {
              lines.push({ text: project.name + (project.technologies?.length ? " [" + project.technologies.join(", ") + "]" : ""), size: 9.5, bold: true, gap: 1 });
              if (project.description) lines.push({ text: project.description, size: 9, gap: 3 });
            }
          }

          const pdf = buildCvPdf(lines);
          reply.header("content-type", "application/pdf");
          reply.header("content-disposition", 'attachment; filename="dexxa-cv.pdf"');
          reply.header("cache-control", "private, no-store");
          reply.send(pdf);
        },
      });

      const SECTION_KINDS = ["publication", "research", "patent", "award", "scholarship", "membership", "volunteer", "leadership", "reference", "soft_skill", "licence"] as const;

      app.get("/v1/candidates/me/sections", {
        schema: { tags: ["candidates"], summary: "Additional profile sections" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const kind = (req.query as any).kind;
          const rows = await db.query(
            "SELECT * FROM candidates.profile_sections WHERE user_id = $1 AND ($2::text IS NULL OR kind = $2) ORDER BY year DESC NULLS LAST, created_at DESC",
            [principal.userId, kind ?? null],
          );
          return { sections: rows };
        },
      });

      app.post("/v1/candidates/me/sections", {
        schema: { tags: ["candidates"], summary: "Add a profile section (publication, award, membership, etc.)" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          await ensureProfile(principal.userId, principal.email);
          const input = parse(z.object({
            kind: z.enum(SECTION_KINDS),
            title: z.string().min(2).max(200),
            subtitle: z.string().max(200).optional(),
            year: z.number().int().min(1900).max(2100).optional(),
            url: z.string().url().max(400).optional(),
            description: z.string().max(2000).optional(),
          }), req.body);
          const id = newId("sec");
          await db.query(
            "INSERT INTO candidates.profile_sections (id, user_id, kind, title, subtitle, year, url, description) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
            [id, principal.userId, input.kind, input.title, input.subtitle ?? null, input.year ?? null, input.url ?? null, input.description ?? null],
          );
          reply.code(201);
          return { id };
        },
      });

      app.delete("/v1/candidates/me/sections/:id", {
        schema: { tags: ["candidates"], summary: "Remove a profile section" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const { id } = req.params as { id: string };
          await db.query("DELETE FROM candidates.profile_sections WHERE id = $1 AND user_id = $2", [id, principal.userId]);
          return { ok: true };
        },
      });

      app.post("/v1/candidates/:slug/endorse", {
        schema: { tags: ["candidates"], summary: "Endorse a skill on a public profile" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const { slug } = req.params as { slug: string };
          const { skill } = parse(z.object({ skill: z.string().min(1).max(60) }), req.body);
          const rows = await db.query<{ user_id: string }>("SELECT user_id FROM candidates.profiles WHERE slug = $1", [slug]);
          const owner = rows[0]?.user_id;
          if (!owner) throw notFound("Profile not found");
          if (owner === principal.userId) throw forbidden("You cannot endorse your own skill");
          await db.query(
            "INSERT INTO candidates.endorsements (user_id, skill, endorser_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",
            [owner, skill, principal.userId],
          );
          const counts = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM candidates.endorsements WHERE user_id = $1 AND skill = $2", [owner, skill]);
          reply.code(201);
          return { skill, endorsements: counts[0]?.n ?? 0 };
        },
      });

      app.get("/v1/candidates/me/blocked-organisations", {
        schema: { tags: ["candidates"], summary: "Organisations hidden from my search (current employer)" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query("SELECT organisation_id, name, created_at FROM candidates.blocked_organisations WHERE user_id = $1", [principal.userId]);
          return { blockedOrganisations: rows };
        },
      });

      app.post("/v1/candidates/me/blocked-organisations", {
        schema: { tags: ["candidates"], summary: "Hide my profile from an organisation" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ organisationId: z.string().min(2).max(80), name: z.string().max(160).optional() }), req.body);
          await db.query(
            "INSERT INTO candidates.blocked_organisations (user_id, organisation_id, name) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",
            [principal.userId, input.organisationId, input.name ?? null],
          );
          reply.code(201);
          return { ok: true };
        },
      });

      app.delete("/v1/candidates/me/blocked-organisations/:organisationId", {
        schema: { tags: ["candidates"], summary: "Unhide an organisation" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const { organisationId } = req.params as { organisationId: string };
          await db.query("DELETE FROM candidates.blocked_organisations WHERE user_id = $1 AND organisation_id = $2", [principal.userId, organisationId]);
          return { ok: true };
        },
      });

      app.get("/v1/candidates/me/variants", {
        schema: { tags: ["candidates"], summary: "Multiple career profiles" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query("SELECT id, name, headline, summary, visibility, is_default FROM candidates.profile_variants WHERE user_id = $1", [principal.userId]);
          return { variants: rows };
        },
      });

      app.post("/v1/candidates/me/variants", {
        schema: { tags: ["candidates"], summary: "Create a career profile variant" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({
            name: z.string().min(2).max(80), headline: z.string().max(160).optional(),
            summary: z.string().max(4000).optional(), visibility: z.enum(["public", "recruiters", "private"]).default("recruiters"),
          }), req.body);
          const id = newId("var");
          await db.query(
            "INSERT INTO candidates.profile_variants (id, user_id, name, headline, summary, visibility) VALUES ($1,$2,$3,$4,$5,$6)",
            [id, principal.userId, input.name, input.headline ?? null, input.summary ?? null, input.visibility],
          );
          reply.code(201);
          return { id };
        },
      });

      app.delete("/v1/candidates/me/variants/:id", {
        schema: { tags: ["candidates"], summary: "Delete a career profile variant" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const { id } = req.params as { id: string };
          await db.query("DELETE FROM candidates.profile_variants WHERE id = $1 AND user_id = $2", [id, principal.userId]);
          return { ok: true };
        },
      });

      app.get("/v1/candidates/me/versions", {
        schema: { tags: ["candidates"], summary: "Profile version history" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query(
            "SELECT id, version, created_at FROM candidates.profile_versions WHERE user_id = $1 ORDER BY version DESC LIMIT 50",
            [principal.userId],
          );
          return { versions: rows };
        },
      });

      app.get("/v1/candidates/me/versions/:version", {
        schema: { tags: ["candidates"], summary: "Read a profile version snapshot" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const version = Number((req.params as any).version);
          const rows = await db.query("SELECT snapshot, created_at FROM candidates.profile_versions WHERE user_id = $1 AND version = $2", [principal.userId, version]);
          if (!rows[0]) throw notFound("Version not found");
          return { version, snapshot: rows[0].snapshot, createdAt: rows[0].created_at };
        },
      });

      app.get("/v1/candidates/me/export", {
        schema: { tags: ["candidates"], summary: "Export my profile data" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const [profile, experiences, educations, skills, certifications, projects, sections, documents] = await Promise.all([
            db.query("SELECT * FROM candidates.profiles WHERE user_id = $1", [principal.userId]),
            db.query("SELECT * FROM candidates.experiences WHERE user_id = $1", [principal.userId]),
            db.query("SELECT * FROM candidates.educations WHERE user_id = $1", [principal.userId]),
            db.query("SELECT skill, level, years FROM candidates.skills WHERE user_id = $1", [principal.userId]),
            db.query("SELECT name, issuer, issued_year FROM candidates.certifications WHERE user_id = $1", [principal.userId]),
            db.query("SELECT name, description, url, technologies FROM candidates.projects WHERE user_id = $1", [principal.userId]),
            db.query("SELECT kind, title, subtitle, year, url FROM candidates.profile_sections WHERE user_id = $1", [principal.userId]),
            db.query("SELECT id, kind, filename, created_at FROM candidates.documents WHERE user_id = $1", [principal.userId]),
          ]);
          const { user_id, ...safeProfile } = profile[0] ?? {};
          reply.header("content-disposition", 'attachment; filename="dexxa-profile-export.json"');
          return reply.send({ exportedAt: new Date().toISOString(), profile: safeProfile, experiences, educations, skills, certifications, projects, sections, documents });
        },
      });

      app.get("/v1/candidates/me/qr.svg", {
        schema: { tags: ["candidates"], summary: "QR code for the public profile" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const profile = await ensureProfile(principal.userId, principal.email, undefined);
          if (profile.visibility !== "public") throw forbidden("Publish your profile before generating a QR code");
          const base = optionalEnv("PUBLIC_WEB_URL") ?? "http://localhost:3000";
          const svg = await QRCode.toString(base + "/candidates/" + profile.slug, { type: "svg", margin: 1, width: 240 });
          reply.header("content-type", "image/svg+xml").header("cache-control", "private, max-age=300");
          return reply.send(svg);
        },
      });

      app.post("/v1/candidates/me/verification", {
        schema: { tags: ["candidates"], summary: "Request profile verification" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          await db.query("UPDATE candidates.profiles SET verification_status = 'pending' WHERE user_id = $1", [principal.userId]);
          return { status: "pending" };
        },
      });

      app.post("/v1/admin/candidates/:userId/verify", {
        schema: { tags: ["admin"], summary: "Approve a candidate profile verification" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.users");
          const { userId } = req.params as { userId: string };
          const input = parse(z.object({ approve: z.boolean().default(true) }), req.body);
          await db.query(
            "UPDATE candidates.profiles SET verification_status = $2, verified_at = CASE WHEN $2 = 'verified' THEN now() ELSE NULL END WHERE user_id = $1",
            [userId, input.approve ? "verified" : "rejected"],
          );
          return { status: input.approve ? "verified" : "rejected" };
        },
      });

      const CV_TEMPLATES = ["classic", "modern", "ats", "academic", "executive", "europass"] as const;
      const hexToRgb = (hex: string): [number, number, number] => {
        const match = /^#?([0-9a-f]{6})$/i.exec(hex) ?? ["000000", "000000"];
        const value = match[1] ?? "6d28d9";
        return [parseInt(value.slice(0, 2), 16) / 255, parseInt(value.slice(2, 4), 16) / 255, parseInt(value.slice(4, 6), 16) / 255];
      };

      async function snapshotFor(userId: string) {
        const [profile, experiences, educations, skills, certifications, projects, sections] = await Promise.all([
          db.query<any>("SELECT full_name, headline, summary, phone, country, city, github_url, linkedin_url, website_url, languages FROM candidates.profiles WHERE user_id = $1", [userId]),
          db.query<any>("SELECT title, company, location, start_date, end_date, is_current, description FROM candidates.experiences WHERE user_id = $1 ORDER BY is_current DESC, start_date DESC", [userId]),
          db.query<any>("SELECT institution, qualification, field_of_study, start_year, end_year FROM candidates.educations WHERE user_id = $1 ORDER BY end_year DESC NULLS LAST", [userId]),
          db.query<any>("SELECT skill, level FROM candidates.skills WHERE user_id = $1 ORDER BY skill", [userId]),
          db.query<any>("SELECT name, issuer, issued_year FROM candidates.certifications WHERE user_id = $1", [userId]),
          db.query<any>("SELECT name, description, url, technologies FROM candidates.projects WHERE user_id = $1", [userId]),
          db.query<any>("SELECT kind, title, subtitle, year FROM candidates.profile_sections WHERE user_id = $1 ORDER BY year DESC NULLS LAST", [userId]),
        ]);
        return { profile: profile[0] ?? {}, experiences, educations, skills, certifications, projects, sections };
      }

      function cvLines(snapshot: any, document: any): CvLine[] {
        const accent = hexToRgb(document.accent ?? "#6d28d9");
        const heading = (text: string): CvLine => ({ text: text.toUpperCase(), size: 9, bold: true, color: accent, gap: 3 });
        const profile = snapshot.profile ?? {};
        const lines: CvLine[] = [];
        lines.push({ text: profile.full_name ?? "Candidate", size: document.template === "executive" ? 22 : 20, bold: true, gap: 2 });
        if (profile.headline) lines.push({ text: profile.headline, size: 12, gap: 2 });
        const contact = [profile.city, profile.country, profile.phone, profile.linkedin_url, profile.github_url, profile.website_url].filter(Boolean).join("  ·  ");
        if (contact) lines.push({ text: contact, size: 9, gap: 4 });
        if (document.template !== "ats") lines.push({ text: "", rule: true, gap: 6 });

        const order: string[] = Array.isArray(document.section_order) && document.section_order.length
          ? document.section_order
          : ["summary", "experience", "education", "skills", "certifications", "projects", "sections"];
        const academic = document.template === "academic";
        if (academic) { const index = order.indexOf("education"); if (index > 0) { order.splice(index, 1); order.unshift("education"); } }

        const month = (value: any) => (value ? new Date(value).toISOString().slice(0, 7) : "");
        for (const section of order) {
          if (section === "summary" && profile.summary) {
            lines.push(heading("Profile"));
            lines.push({ text: profile.summary, size: 10, gap: 8 });
          }
          if (section === "experience" && snapshot.experiences?.length) {
            lines.push(heading("Experience"));
            for (const experience of snapshot.experiences) {
              lines.push({ text: experience.title + " — " + experience.company + "  (" + month(experience.start_date) + " – " + (experience.is_current ? "Present" : month(experience.end_date)) + ")", size: 10, bold: true, gap: 1 });
              if (experience.description) lines.push({ text: experience.description, size: 9.5, gap: 5 });
            }
          }
          if (section === "education" && snapshot.educations?.length) {
            lines.push(heading("Education"));
            for (const education of snapshot.educations) {
              lines.push({ text: education.qualification + ", " + education.institution + (education.end_year ? " (" + education.end_year + ")" : "") + (education.field_of_study ? " — " + education.field_of_study : ""), size: 10, gap: 2 });
            }
          }
          if (section === "skills" && snapshot.skills?.length) {
            lines.push(heading("Skills"));
            lines.push({ text: snapshot.skills.map((skill: any) => skill.skill + (document.template === "ats" ? "" : " (" + skill.level + ")")).join(", "), size: 9.5, gap: 8 });
          }
          if (section === "certifications" && snapshot.certifications?.length) {
            lines.push(heading("Certifications"));
            for (const certification of snapshot.certifications) lines.push({ text: certification.name + (certification.issuer ? " — " + certification.issuer : "") + (certification.issued_year ? " (" + certification.issued_year + ")" : ""), size: 9.5, gap: 2 });
          }
          if (section === "projects" && snapshot.projects?.length) {
            lines.push(heading("Projects"));
            for (const project of snapshot.projects) {
              lines.push({ text: project.name + (project.technologies?.length ? " [" + project.technologies.join(", ") + "]" : ""), size: 9.5, bold: true, gap: 1 });
              if (project.description) lines.push({ text: project.description, size: 9, gap: 3 });
            }
          }
          if (section === "sections" && snapshot.sections?.length) {
            const groups = new Map<string, any[]>();
            for (const item of snapshot.sections) { const list = groups.get(item.kind) ?? []; list.push(item); groups.set(item.kind, list); }
            for (const [kind, items] of groups) {
              lines.push(heading(kind.replace(/_/g, " ")));
              for (const item of items) lines.push({ text: item.title + (item.subtitle ? " — " + item.subtitle : "") + (item.year ? " (" + item.year + ")" : ""), size: 9.5, gap: 2 });
            }
          }
        }
        return lines;
      }

      function analyseCv(snapshot: any, document: any) {
        const profile = snapshot.profile ?? {};
        const issues: string[] = [];
        const missing: string[] = [];
        if (!profile.full_name) missing.push("full name");
        if (!profile.headline) missing.push("headline");
        if (!profile.summary) missing.push("summary");
        if (!snapshot.experiences?.length) missing.push("experience");
        if (!snapshot.educations?.length) missing.push("education");
        if ((snapshot.skills?.length ?? 0) < 3) missing.push("at least 3 skills");
        if (!profile.phone && !profile.linkedin_url && !profile.github_url) missing.push("contact channel");
        const descriptionText = (snapshot.experiences ?? []).map((item: any) => item.description ?? "").join(" ");
        if (!/\d/.test(descriptionText)) issues.push("Add quantified achievements (numbers, percentages, scale) to experience bullets.");
        if ((profile.summary?.length ?? 0) > 0 && profile.summary.length < 80) issues.push("Summary is short; aim for 2–4 lines.");
        if ((snapshot.experiences?.length ?? 0) > 6) issues.push("Consider trimming older roles to keep the CV to two pages.");
        const atsFriendly = document.template === "ats" || document.template === "classic";
        if (!atsFriendly) issues.push("This template uses accent colour; choose ATS or Classic for strict parsers.");
        const score = Math.max(0, 100 - missing.length * 12 - issues.length * 6);
        return { score, issues, missing, atsFriendly, pageEstimate: Math.max(1, Math.ceil((snapshot.experiences?.length ?? 0) / 3) + 1) };
      }

      async function loadCv(userId: string, id: string) {
        const rows = await db.query<any>("SELECT * FROM candidates.cv_documents WHERE id = $1 AND user_id = $2", [id, userId]);
        return rows[0] ?? null;
      }

      app.get("/v1/candidates/me/documents/:id/download", {
        schema: { tags: ["candidates"], summary: "Download my document" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const rows = await db.query<any>("SELECT * FROM candidates.documents WHERE id = $1 AND user_id = $2", [(req.params as any).id, principal.userId]);
          const document = rows[0];
          if (!document) throw notFound("Document not found");
          const buffer = storage.read(document.storage_key);
          if (!buffer) throw notFound("File not found");
          reply.header("content-type", document.content_type).header("content-disposition", 'attachment; filename="' + document.filename.replace(/"/g, "") + '"');
          return reply.send(buffer);
        },
      });

      app.post("/v1/candidates/me/documents/:id/signed-url", {
        schema: { tags: ["candidates"], summary: "Create a short-lived signed download URL" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query<any>("SELECT * FROM candidates.documents WHERE id = $1 AND user_id = $2", [(req.params as any).id, principal.userId]);
          const document = rows[0];
          if (!document) throw notFound("Document not found");
          const secret = optionalEnv("STORAGE_SIGNING_SECRET") ?? optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
          return { url: signStorageUrl(document.storage_key, secret, 300), expiresIn: 300 };
        },
      });

      app.get("/v1/public/files", {
        schema: { tags: ["files"], summary: "Signed file download", security: [] },
        handler: async (req, reply) => {
          const q = req.query as { key?: string; exp?: string; sig?: string };
          const secret = optionalEnv("STORAGE_SIGNING_SECRET") ?? optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
          if (!q.key || !q.exp || !q.sig || !verifyStorageUrl(q.key, Number(q.exp), q.sig, secret)) {
            reply.code(401);
            return { code: "invalid_signature" };
          }
          const buffer = storage.read(q.key);
          if (!buffer) throw notFound("File not found");
          reply.header("content-type", "application/octet-stream").header("cache-control", "private, max-age=60");
          return reply.send(buffer);
        },
      });

      app.post("/v1/candidates/me/activity", {
        schema: { tags: ["candidates"], summary: "Record a search or job view" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ type: z.enum(["search", "view"]), query: z.string().max(200).optional(), jobId: z.string().max(80).optional() }), req.body);
          await db.query("INSERT INTO candidates.candidate_activity (id, user_id, type, query, job_id) VALUES ($1,$2,$3,$4,$5)", [newId("act"), principal.userId, input.type, input.query ?? null, input.jobId ?? null]);
          reply.code(201);
          return { recorded: true };
        },
      });

      app.get("/v1/candidates/me/activity/summary", {
        schema: { tags: ["candidates"], summary: "My search and view activity" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query<any>(
            "SELECT count(*) FILTER (WHERE type = 'search')::int AS searches, count(DISTINCT query) FILTER (WHERE type = 'search')::int AS distinct_searches, count(*) FILTER (WHERE type = 'view')::int AS views, count(DISTINCT job_id) FILTER (WHERE type = 'view')::int AS distinct_views FROM candidates.candidate_activity WHERE user_id = $1",
            [principal.userId],
          );
          return rows[0] ?? { searches: 0, distinct_searches: 0, views: 0, distinct_views: 0 };
        },
      });

      app.get("/v1/candidates/me/saved-jobs", {
        schema: { tags: ["candidates"], summary: "Saved jobs" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          return { jobIds: (await db.query("SELECT job_id FROM candidates.saved_jobs WHERE user_id = $1 ORDER BY created_at DESC", [principal.userId])).map((row: any) => row.job_id) };
        },
      });

      app.post("/v1/candidates/me/saved-jobs", {
        schema: { tags: ["candidates"], summary: "Save a job" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ jobId: z.string().min(2).max(80) }), req.body);
          await db.query("INSERT INTO candidates.saved_jobs (user_id, job_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [principal.userId, input.jobId]);
          reply.code(201);
          return { saved: true };
        },
      });

      app.delete("/v1/candidates/me/saved-jobs/:jobId", {
        schema: { tags: ["candidates"], summary: "Remove a saved job" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          await db.query("DELETE FROM candidates.saved_jobs WHERE user_id = $1 AND job_id = $2", [principal.userId, (req.params as any).jobId]);
          return { removed: true };
        },
      });

      app.post("/v1/candidates/me/cv", {
        schema: { tags: ["cv"], summary: "Create a CV document from the profile" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({
            name: z.string().min(2).max(80),
            template: z.enum(CV_TEMPLATES).default("classic"),
            font: z.enum(["helvetica", "times"]).default("helvetica"),
            accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#6d28d9"),
            margin: z.number().int().min(20).max(90).default(50),
            sectionOrder: z.array(z.string().max(40)).max(20).default([]),
          }), req.body);
          await ensureProfile(principal.userId, principal.email);
          const snapshot = await snapshotFor(principal.userId);
          const id = newId("cv");
          await db.transaction(async (tx) => {
            await tx.query(
              "INSERT INTO candidates.cv_documents (id, user_id, name, template, font, accent, margin, section_order, snapshot) " +
                "VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb)",
              [id, principal.userId, input.name, input.template, input.font, input.accent, input.margin,
               JSON.stringify(input.sectionOrder), JSON.stringify(snapshot)],
            );
            await tx.query(
              "INSERT INTO candidates.cv_versions (id, document_id, version, snapshot) VALUES ($1,$2,1,$3::jsonb)",
              [newId("cvv"), id, JSON.stringify(snapshot)],
            );
          });
          reply.code(201);
          return { id, version: 1 };
        },
      });

      app.get("/v1/candidates/me/cv", {
        schema: { tags: ["cv"], summary: "My CV documents" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query(
            "SELECT id, name, template, font, accent, margin, version, verified, updated_at FROM candidates.cv_documents WHERE user_id = $1 ORDER BY updated_at DESC",
            [principal.userId],
          );
          return { documents: rows };
        },
      });

      app.get("/v1/candidates/me/cv/:id", {
        schema: { tags: ["cv"], summary: "CV document detail" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const document = await loadCv(principal.userId, (req.params as any).id);
          if (!document) throw notFound("CV not found");
          return { document };
        },
      });

      app.put("/v1/candidates/me/cv/:id", {
        schema: { tags: ["cv"], summary: "Update a CV and create a new version" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const { id } = req.params as { id: string };
          const document = await loadCv(principal.userId, id);
          if (!document) throw notFound("CV not found");
          const input = parse(z.object({
            name: z.string().min(2).max(80).optional(),
            template: z.enum(CV_TEMPLATES).optional(),
            font: z.enum(["helvetica", "times"]).optional(),
            accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
            margin: z.number().int().min(20).max(90).optional(),
            sectionOrder: z.array(z.string().max(40)).max(20).optional(),
          }), req.body);
          const snapshot = await snapshotFor(principal.userId);
          const version = document.version + 1;
          await db.transaction(async (tx) => {
            await tx.query(
              "UPDATE candidates.cv_documents SET name = COALESCE($2,name), template = COALESCE($3,template), font = COALESCE($4,font), " +
                "accent = COALESCE($5,accent), margin = COALESCE($6,margin), section_order = COALESCE($7::jsonb, section_order), " +
                "snapshot = $8::jsonb, version = $9, updated_at = now() WHERE id = $1",
              [id, input.name ?? null, input.template ?? null, input.font ?? null, input.accent ?? null, input.margin ?? null,
               input.sectionOrder ? JSON.stringify(input.sectionOrder) : null, JSON.stringify(snapshot), version],
            );
            await tx.query(
              "INSERT INTO candidates.cv_versions (id, document_id, version, snapshot) VALUES ($1,$2,$3,$4::jsonb)",
              [newId("cvv"), id, version, JSON.stringify(snapshot)],
            );
          });
          return { id, version };
        },
      });

      app.delete("/v1/candidates/me/cv/:id", {
        schema: { tags: ["cv"], summary: "Delete a CV" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          await db.query("DELETE FROM candidates.cv_documents WHERE id = $1 AND user_id = $2", [(req.params as any).id, principal.userId]);
          return { ok: true };
        },
      });

      app.post("/v1/candidates/me/cv/:id/duplicate", {
        schema: { tags: ["cv"], summary: "Duplicate a CV" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const document = await loadCv(principal.userId, (req.params as any).id);
          if (!document) throw notFound("CV not found");
          const id = newId("cv");
          await db.query(
            "INSERT INTO candidates.cv_documents (id, user_id, name, template, font, accent, margin, section_order, snapshot) " +
              "VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb)",
            [id, principal.userId, document.name + " (copy)", document.template, document.font, document.accent, document.margin,
             JSON.stringify(document.section_order), JSON.stringify(document.snapshot)],
          );
          await db.query("INSERT INTO candidates.cv_versions (id, document_id, version, snapshot) VALUES ($1,$2,1,$3::jsonb)",
            [newId("cvv"), id, JSON.stringify(document.snapshot)]);
          reply.code(201);
          return { id };
        },
      });

      app.get("/v1/candidates/me/cv/:id/versions", {
        schema: { tags: ["cv"], summary: "CV version history" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const document = await loadCv(principal.userId, (req.params as any).id);
          if (!document) throw notFound("CV not found");
          const rows = await db.query("SELECT version, created_at FROM candidates.cv_versions WHERE document_id = $1 ORDER BY version DESC", [document.id]);
          return { versions: rows };
        },
      });

      app.get("/v1/candidates/me/cv/:id/export", {
        schema: { tags: ["cv"], summary: "Export a CV as PDF, DOCX or plain text" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const document = await loadCv(principal.userId, (req.params as any).id);
          if (!document) throw notFound("CV not found");
          const format = String((req.query as any).format ?? "pdf");
          const snapshot = document.snapshot ?? {};
          const lines = cvLines(snapshot, document);
          const safeName = String(document.name).replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 60);
          if (format === "txt") {
            reply.header("content-type", "text/plain; charset=utf-8").header("content-disposition", 'attachment; filename="' + safeName + '.txt"');
            return reply.send(lines.map((line) => line.text).join("\n"));
          }
          if (format === "docx") {
            const buffer = buildDocx(lines.map((line) => ({ text: line.text, bold: line.bold, size: line.size })));
            reply.header("content-type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
              .header("content-disposition", 'attachment; filename="' + safeName + '.docx"');
            return reply.send(buffer);
          }
          const pdf = buildCvPdf(lines, { font: document.font, margin: document.margin });
          reply.header("content-type", "application/pdf").header("content-disposition", 'attachment; filename="' + safeName + '.pdf"');
          return reply.send(pdf);
        },
      });

      app.post("/v1/candidates/me/cv/:id/analyse", {
        schema: { tags: ["cv"], summary: "Quality, ATS and completeness analysis" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const document = await loadCv(principal.userId, (req.params as any).id);
          if (!document) throw notFound("CV not found");
          return { analysis: analyseCv(document.snapshot ?? {}, document) };
        },
      });

      app.post("/v1/candidates/me/cv/:id/shares", {
        schema: { tags: ["cv"], summary: "Create a protected, expiring CV share link" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const document = await loadCv(principal.userId, (req.params as any).id);
          if (!document) throw notFound("CV not found");
          const input = parse(z.object({
            password: z.string().min(6).max(100).optional(),
            expiresInDays: z.number().int().min(1).max(365).default(14),
            maxDownloads: z.number().int().min(1).max(1000).default(25),
          }), req.body);
          const token = randomToken(18);
          const passwordHash = input.password ? await hashPassword(input.password) : null;
          const id = newId("sh");
          await db.query(
            "INSERT INTO candidates.cv_shares (id, document_id, token, password_hash, expires_at, max_downloads) VALUES ($1,$2,$3,$4, now() + ($5 || ' days')::interval, $6)",
            [id, document.id, token, passwordHash, String(input.expiresInDays), input.maxDownloads],
          );
          reply.code(201);
          return { id, token, url: "/cv/shared/" + token, expiresInDays: input.expiresInDays, passwordProtected: Boolean(passwordHash), maxDownloads: input.maxDownloads };
        },
      });

      app.get("/v1/candidates/me/cv/:id/shares", {
        schema: { tags: ["cv"], summary: "Shares for a CV" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const document = await loadCv(principal.userId, (req.params as any).id);
          if (!document) throw notFound("CV not found");
          const rows = await db.query(
            "SELECT id, expires_at, max_downloads, downloads, revoked_at, created_at FROM candidates.cv_shares WHERE document_id = $1 ORDER BY created_at DESC",
            [document.id],
          );
          return { shares: rows };
        },
      });

      app.delete("/v1/candidates/me/cv/:id/shares/:shareId", {
        schema: { tags: ["cv"], summary: "Revoke a CV share" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const document = await loadCv(principal.userId, (req.params as any).id);
          if (!document) throw notFound("CV not found");
          await db.query(
            "UPDATE candidates.cv_shares SET revoked_at = now() WHERE id = $1 AND document_id = $2",
            [(req.params as any).shareId, document.id],
          );
          return { revoked: true };
        },
      });

      app.get("/v1/public/cv/:token", {
        schema: { tags: ["cv"], summary: "Open a shared CV", security: [] },
        handler: async (req, reply) => {
          const token = (req.params as any).token as string;
          const format = String((req.query as any).format ?? "json");
          const password = (req.query as any).password as string | undefined;
          const rows = await db.query<any>("SELECT * FROM candidates.cv_shares WHERE token = $1", [token]);
          const share = rows[0];
          const deny = async (outcome: string, status: number, message: string) => {
            if (share) await db.query(
              "INSERT INTO candidates.cv_share_access (id, share_id, ip, user_agent, outcome) VALUES ($1,$2,$3,$4,$5)",
              [newId("acc"), share.id, (req.headers["x-forwarded-for"] as string) ?? req.ip ?? null, req.headers["user-agent"] ?? null, outcome],
            );
            reply.code(status);
            return { code: outcome, detail: message };
          };
          if (!share) return deny("not_found", 404, "Share link not found");
          if (share.revoked_at) return deny("revoked", 410, "This share link was revoked");
          if (share.expires_at && new Date(share.expires_at).getTime() < Date.now()) return deny("expired", 410, "This share link expired");
          if (share.max_downloads !== null && share.downloads >= share.max_downloads) return deny("limit_reached", 429, "Download limit reached");
          if (share.password_hash) {
            if (!password) return deny("password_required", 401, "This share link requires a password");
            if (!(await verifyPassword(share.password_hash, password))) return deny("invalid_password", 401, "Incorrect password");
          }
          const documentRows = await db.query<any>("SELECT * FROM candidates.cv_documents WHERE id = $1", [share.document_id]);
          const document = documentRows[0];
          if (!document) return deny("not_found", 404, "CV not found");
          const lines = cvLines(document.snapshot ?? {}, document);

          if (format === "pdf") {
            if (share.max_downloads !== null && share.downloads >= share.max_downloads) return deny("limit_reached", 429, "Download limit reached");
            await db.query("UPDATE candidates.cv_shares SET downloads = downloads + 1 WHERE id = $1", [share.id]);
            await db.query(
              "INSERT INTO candidates.cv_share_access (id, share_id, ip, user_agent, outcome) VALUES ($1,$2,$3,$4,'downloaded')",
              [newId("acc"), share.id, (req.headers["x-forwarded-for"] as string) ?? req.ip ?? null, req.headers["user-agent"] ?? null],
            );
            reply.header("content-type", "application/pdf").header("content-disposition", 'attachment; filename="cv.pdf"');
            return reply.send(buildCvPdf(lines, { font: document.font, margin: document.margin }));
          }
          await db.query(
            "INSERT INTO candidates.cv_share_access (id, share_id, ip, user_agent, outcome) VALUES ($1,$2,$3,$4,'viewed')",
            [newId("acc"), share.id, (req.headers["x-forwarded-for"] as string) ?? req.ip ?? null, req.headers["user-agent"] ?? null],
          );
          return { document: { name: document.name, template: document.template, version: document.version }, lines: lines.map((line) => line.text) };
        },
      });

      app.get("/v1/candidates/me/cover-letter", {
        schema: { tags: ["cv"], summary: "Generate a cover letter as PDF or text" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const q = req.query as { jobTitle?: string; company?: string; format?: string };
          if (!q.jobTitle) throw badRequest("jobTitle is required");
          const profile = await ensureProfile(principal.userId, principal.email, undefined);
          const experiences = await db.query<any>("SELECT title, company FROM candidates.experiences WHERE user_id = $1 ORDER BY is_current DESC LIMIT 1", [principal.userId]);
          const latest = experiences[0];
          const lines: CvLine[] = [
            { text: profile.full_name ?? principal.email.split("@")[0], size: 16, bold: true, gap: 4 },
            { text: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }), size: 9, gap: 10 },
            { text: "Dear Hiring Team" + (q.company ? " at " + q.company : "") + ",", size: 10, gap: 10 },
            { text: "I am writing to apply for the " + q.jobTitle + " role. " + (profile.summary ?? "I bring hands-on experience delivering reliable work in fast-moving teams."), size: 10, gap: 8 },
            ...(latest ? [{ text: "Most recently I worked as " + latest.title + " at " + latest.company + ", where I focused on measurable outcomes and collaboration across disciplines.", size: 10, gap: 8 } as CvLine] : []),
            { text: "I would welcome the opportunity to discuss how my experience matches your needs. Thank you for your time and consideration.", size: 10, gap: 12 },
            { text: "Sincerely,", size: 10, gap: 2 },
            { text: profile.full_name ?? principal.email.split("@")[0], size: 10, bold: true, gap: 2 },
          ];
          if (q.format === "txt") {
            reply.header("content-type", "text/plain; charset=utf-8");
            return reply.send(lines.map((line) => line.text).join("\n"));
          }
          reply.header("content-type", "application/pdf").header("content-disposition", 'attachment; filename="cover-letter.pdf"');
          return reply.send(buildCvPdf(lines, { font: "helvetica" }));
        },
      });

      app.get("/v1/candidates/me/bio", {
        schema: { tags: ["cv"], summary: "Professional biography" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const profile = await ensureProfile(principal.userId, principal.email, undefined);
          const experiences = await db.query<any>("SELECT title, company FROM candidates.experiences WHERE user_id = $1 ORDER BY is_current DESC LIMIT 2", [principal.userId]);
          const skills = await db.query<{ skill: string }>("SELECT skill FROM candidates.skills WHERE user_id = $1 LIMIT 5", [principal.userId]);
          const name = profile.full_name ?? principal.email.split("@")[0];
          const current = experiences[0];
          const bio = name + (profile.headline ? " is a " + profile.headline.toLowerCase() : "") + "." +
            (current ? " Currently " + current.title + " at " + current.company + "." : "") +
            (profile.summary ? " " + profile.summary : "") +
            (skills.length ? " Core skills include " + skills.map((skill) => skill.skill).join(", ") + "." : "");
          return { bio, length: bio.length };
        },
      });

      app.post("/v1/candidates/me/cv/parse", {
        schema: { tags: ["cv"], summary: "Parse an uploaded CV (PDF, DOCX, TXT, MD)" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          if (!principal.userId) throw forbidden("Authentication required");
          const input = parse(z.object({ filename: z.string().min(3).max(200), contentBase64: z.string().min(8).max(12_000_000) }), req.body);
          const buffer = Buffer.from(input.contentBase64, "base64");
          if (buffer.length > 8 * 1024 * 1024) throw badRequest("File exceeds the 8MB limit");
          const { text, format } = extractText(input.filename, buffer);
          const words = text.split(/\s+/).filter(Boolean).length;
          return { format, words, textPreview: text.slice(0, 2000), skills: extractSkills(text), sections: detectSections(text), summary: summarise(text) };
        },
      });

      app.post("/v1/candidates/me/cv/import", {
        schema: { tags: ["cv"], summary: "Import an external CV into the document builder" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ filename: z.string().min(3).max(200), contentBase64: z.string().min(8).max(12_000_000), name: z.string().min(2).max(80).optional() }), req.body);
          const buffer = Buffer.from(input.contentBase64, "base64");
          if (buffer.length > 8 * 1024 * 1024) throw badRequest("File exceeds the 8MB limit");
          const { text, format } = extractText(input.filename, buffer);
          const skills = extractSkills(text);
          const sections = detectSections(text);
          await ensureProfile(principal.userId, principal.email);
          const profileRows = await db.query<any>("SELECT full_name, headline FROM candidates.profiles WHERE user_id = $1", [principal.userId]);
          const snapshot = {
            profile: { ...(profileRows[0] ?? {}), summary: summarise(text), headline: profileRows[0]?.headline ?? "Imported CV" },
            experiences: [], educations: [], certifications: [], projects: [],
            skills: skills.map((skill) => ({ skill, level: "intermediate" })),
            sections: [{ kind: "imported", title: "Imported CV (" + format + ")", description: text.slice(0, 4000) }],
          };
          const id = newId("cv");
          await db.transaction(async (tx) => {
            await tx.query(
              "INSERT INTO candidates.cv_documents (id, user_id, name, template, font, accent, margin, section_order, snapshot) " +
                "VALUES ($1,$2,$3,'classic','helvetica','#6d28d9',50,$4::jsonb,$5::jsonb)",
              [id, principal.userId, input.name ?? input.filename.replace(/\.[^.]+$/, "").slice(0, 60), JSON.stringify(sections), JSON.stringify(snapshot)],
            );
            await tx.query("INSERT INTO candidates.cv_versions (id, document_id, version, snapshot) VALUES ($1,$2,1,$3::jsonb)",
              [newId("cvv"), id, JSON.stringify(snapshot)]);
          });
          reply.code(201);
          return { id, format, skills: skills.length, words: text.split(/\s+/).filter(Boolean).length, sections };
        },
      });

      app.get("/v1/candidates/:slug", {
        schema: { tags: ["candidates"], summary: "Public candidate profile by slug", security: [] },
        handler: async (req) => {
          const { slug } = req.params as { slug: string };
          const rows = await db.query<any>(
            "SELECT user_id, slug, full_name, headline, summary, country, city, visibility, completeness, updated_at, " +
              "photo_url, github_url, linkedin_url, website_url, work_authorisation, relocation_preference, " +
              "preferred_locations, preferred_industries, languages " +
              "FROM candidates.profiles WHERE slug = $1 AND visibility = 'public' AND open_to_work = true AND confidential_mode = false", [slug],
          );
          const profile = rows[0];
          if (!profile) throw notFound("Profile not found or not public");
          const [experiences, educations, skills, certifications, projects] = await Promise.all([
            db.query("SELECT title, company, location, start_date, end_date, is_current, description FROM candidates.experiences WHERE user_id = $1 ORDER BY start_date DESC", [profile.user_id]),
            db.query("SELECT institution, qualification, field_of_study, start_year, end_year FROM candidates.educations WHERE user_id = $1", [profile.user_id]),
            db.query("SELECT skill, level FROM candidates.skills WHERE user_id = $1", [profile.user_id]),
            db.query("SELECT name, issuer, issued_year FROM candidates.certifications WHERE user_id = $1", [profile.user_id]),
            db.query("SELECT name, description, url, technologies FROM candidates.projects WHERE user_id = $1", [profile.user_id]),
          ]);
          const sections = await db.query("SELECT kind, title, subtitle, year, url, description FROM candidates.profile_sections WHERE user_id = $1 ORDER BY year DESC NULLS LAST", [profile.user_id]);
          const endorsements = await db.query("SELECT skill, count(*)::int AS count FROM candidates.endorsements WHERE user_id = $1 GROUP BY skill", [profile.user_id]);
          return { profile: { ...profile, user_id: undefined }, experiences, educations, skills, certifications, projects, sections, endorsements };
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
              "AND ($5::text IS NULL OR NOT EXISTS (SELECT 1 FROM candidates.blocked_organisations b WHERE b.user_id = p.user_id AND b.organisation_id = $5)) " +
              "GROUP BY p.user_id ORDER BY p.completeness DESC LIMIT $4",
            [q.country ?? null, q.q ?? null, q.skill ?? null, limit, principal.organisationId ?? null],
          );
          return { candidates: rows };
        },
      });
    },
  });
  service.app.log.info("candidates ready");
}

main().catch((err) => { log.error({ err }, "candidates failed to start"); process.exit(1); });
