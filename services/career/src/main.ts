import QRCode from "qrcode";
import { buildCvPdf, type CvLine } from "@dexxa/kernel";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";
import {
  authHelpers, createDatabase, createService, createTokenVerifier, emitEvent, envInt, loadDotEnv,
  newId, notFound, optionalEnv, parse, registerInbox, runMigrations, sharedTablesSQL,
  startOutboxPublisher, createLogger, randomToken, badRequest,
} from "@dexxa/kernel";

loadDotEnv();
const log = createLogger("career");
const PORT = envInt("CAREER_PORT", 4008);
const SCHEMA = "career";
const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "migrations");

const DEFAULT_MILESTONES: Array<[string, string, number]> = [
  ["profile", "Complete professional profile", 15],
  ["cv", "Create your first CV", 15],
  ["assessment", "Complete a career assessment", 15],
  ["mock_interview", "Complete a mock interview", 15],
  ["apply", "Apply to a graduate opportunity", 20],
  ["interview_ready", "Attend your first interview", 10],
  ["employed", "Accept your first offer", 10],
];

const PASSPORT_SELECT = "SELECT user_id, institution_id, institution_name, programme, level, expected_graduation, " +
  "readiness, visibility, created_at, updated_at FROM career.passports";

async function main() {
  const db = await createDatabase({ service: SCHEMA, dataDir: path.resolve("var/data/career") });
  await runMigrations(db, migrationsDir, SCHEMA);
  await db.exec(sharedTablesSQL(SCHEMA));

  const issuer = optionalEnv("JWT_ISSUER") ?? "http://127.0.0.1:4001";
  const identityUrl = optionalEnv("IDENTITY_URL") ?? "http://127.0.0.1:4001";
  const internalSecret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
  const busUrl = optionalEnv("BUS_URL") ?? "http://127.0.0.1:4011";
  const verifier = createTokenVerifier({ issuer, jwksUrl: identityUrl + "/.well-known/jwks.json" });
  const publisher = startOutboxPublisher({ db, schema: SCHEMA, service: SCHEMA, busUrl, secret: internalSecret });

  async function ensurePassport(userId: string) {
    const existing = await db.query<any>(PASSPORT_SELECT + " WHERE user_id = $1", [userId]);
    if (existing[0]) return existing[0];
    await db.query("INSERT INTO career.passports (user_id) VALUES ($1) ON CONFLICT DO NOTHING", [userId]);
    for (const [key, label, weight] of DEFAULT_MILESTONES) {
      await db.query(
        "INSERT INTO career.milestones (id, user_id, key, label, weight) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
        [newId("ms"), userId, key, label, weight],
      );
    }
    const rows = await db.query<any>(PASSPORT_SELECT + " WHERE user_id = $1", [userId]);
    return rows[0];
  }

  async function recompute(userId: string) {
    const rows = await db.query<any>(
      "SELECT weight, status FROM career.milestones WHERE user_id = $1", [userId],
    );
    const total = rows.reduce((sum, r) => sum + r.weight, 0) || 1;
    const done = rows.filter((r) => r.status === "completed").reduce((sum, r) => sum + r.weight, 0);
    const readiness = Math.round((done / total) * 100);
    await db.query("UPDATE career.passports SET readiness = $2, updated_at = now() WHERE user_id = $1", [userId, readiness]);
    return readiness;
  }

  async function completeMilestone(userId: string, key: string) {
    await ensurePassport(userId);
    await db.query(
      "UPDATE career.milestones SET status = 'completed', completed_at = COALESCE(completed_at, now()) WHERE user_id = $1 AND key = $2",
      [userId, key],
    );
    return recompute(userId);
  }

  const service = await createService({
    name: "career",
    version: "1.0.0",
    port: PORT,
    description: "Student career passports, readiness scoring, milestones and career plans.",
    checks: [{ name: "database", check: () => db.ping() }],
    onShutdown: async () => { publisher.stop(); await db.close(); },
    register: async (app) => {
      const helpers = authHelpers(verifier);

      registerInbox(app, {
        db, schema: SCHEMA, secret: internalSecret, service: SCHEMA,
        handlers: {
          "user.registered": async (evt) => {
            if (evt.payload.kind !== "student") return;
            await ensurePassport(evt.payload.userId as string);
          },
          "application.submitted": async (evt) => {
            await completeMilestone(evt.payload.candidateId as string, "apply");
          },
          "interview.scheduled": async (evt) => {
            await completeMilestone(evt.payload.candidateId as string, "interview_ready");
          },
          "offer.accepted": async (evt) => {
            await completeMilestone(evt.payload.candidateId as string, "employed");
          },
        },
      });

      app.get("/v1/career/passport", {
        schema: { tags: ["career"], summary: "My career passport" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const passport = await ensurePassport(principal.userId);
          await recompute(principal.userId);
          const milestones = await db.query(
            "SELECT key, label, weight, status, completed_at FROM career.milestones WHERE user_id = $1 ORDER BY weight DESC", [principal.userId],
          );
          const plan = await db.query("SELECT stage, goals FROM career.career_plans WHERE user_id = $1", [principal.userId]);
          const fresh = await db.query<any>(PASSPORT_SELECT + " WHERE user_id = $1", [principal.userId]);
          return {
            passport: { ...fresh[0], readinessExplanation: "Readiness is the weighted share of completed career milestones. It is a preparation indicator, not a judgement of employability." },
            milestones, careerPlan: plan[0] ?? null,
          };
        },
      });

      app.put("/v1/career/passport", {
        schema: { tags: ["career"], summary: "Update passport academic details" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          await ensurePassport(principal.userId);
          const input = parse(z.object({
            institutionId: z.string().optional(),
            institutionName: z.string().max(200).optional(),
            programme: z.string().max(160).optional(),
            level: z.string().max(60).optional(),
            expectedGraduation: z.string().optional(),
            visibility: z.enum(["private", "link", "public"]).optional(),
          }), req.body);
          await db.query(
            "UPDATE career.passports SET institution_id = COALESCE($2, institution_id), institution_name = COALESCE($3, institution_name), " +
              "programme = COALESCE($4, programme), level = COALESCE($5, level), expected_graduation = COALESCE($6::date, expected_graduation), " +
              "visibility = COALESCE($7, visibility), updated_at = now() WHERE user_id = $1",
            [principal.userId, input.institutionId ?? null, input.institutionName ?? null, input.programme ?? null,
             input.level ?? null, input.expectedGraduation ?? null, input.visibility ?? null],
          );
          return { ok: true };
        },
      });

      app.post("/v1/career/milestones/:key/complete", {
        schema: { tags: ["career"], summary: "Mark a milestone complete" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const { key } = req.params as { key: string };
          const readiness = await completeMilestone(principal.userId, key);
          return { readiness };
        },
      });

      app.post("/v1/career/passport/share", {
        schema: { tags: ["career"], summary: "Create a shareable passport token" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const passport = await ensurePassport(principal.userId);
          let token = passport.share_token;
          if (!token) {
            token = randomToken(18);
            await db.query("UPDATE career.passports SET share_token = $2, visibility = 'link', updated_at = now() WHERE user_id = $1", [principal.userId, token]);
            await db.transaction(async (tx) => {
              await emitEvent(tx, SCHEMA, SCHEMA, {
                type: "student.career_passport.created", aggregateType: "passport", aggregateId: principal.userId,
                payload: { userId: principal.userId },
              });
            });
          }
          return { token, url: "/passport/" + token };
        },
      });

      app.get("/v1/career/passport/public/:token", {
        schema: { tags: ["career"], summary: "Public passport by share token", security: [] },
        handler: async (req) => {
          const { token } = req.params as { token: string };
          const rows = await db.query<any>(PASSPORT_SELECT + " WHERE share_token = $1", [token]);
          if (!rows[0] || rows[0].visibility === "private") throw notFound("Passport not available");
          const milestones = await db.query(
            "SELECT key, label, status FROM career.milestones WHERE user_id = $1", [rows[0].user_id],
          );
          return { passport: { ...rows[0], user_id: undefined }, milestones };
        },
      });

      app.get("/v1/career/achievements", {
        schema: { tags: ["career"], summary: "My achievements and projects" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          return { achievements: await db.query("SELECT id, kind, title, organisation, description, year, grade, url, verified, created_at FROM career.achievements WHERE user_id = $1 ORDER BY year DESC NULLS LAST, created_at DESC", [principal.userId]) };
        },
      });

      app.post("/v1/career/achievements", {
        schema: { tags: ["career"], summary: "Add an achievement, project or internship" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({
            kind: z.enum(["achievement", "project", "internship", "certification", "extracurricular"]).default("achievement"),
            title: z.string().min(2).max(160),
            organisation: z.string().max(160).optional(),
            description: z.string().max(1000).optional(),
            year: z.number().int().min(1980).max(2100).optional(),
            grade: z.string().max(40).optional(),
            url: z.string().url().max(500).optional(),
          }), req.body);
          const id = newId("ach");
          await db.query("INSERT INTO career.achievements (id, user_id, kind, title, organisation, description, year, grade, url) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
            [id, principal.userId, input.kind, input.title, input.organisation ?? null, input.description ?? null, input.year ?? null, input.grade ?? null, input.url ?? null]);
          reply.code(201);
          return { id };
        },
      });

      app.delete("/v1/career/achievements/:id", {
        schema: { tags: ["career"], summary: "Remove an achievement" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          await db.query("DELETE FROM career.achievements WHERE id = $1 AND user_id = $2", [(req.params as any).id, principal.userId]);
          return { removed: true };
        },
      });

      app.get("/v1/career/verification", {
        schema: { tags: ["career"], summary: "My student verification" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          return { verification: (await db.query("SELECT id, institution, student_id, email, status, verified_at, created_at FROM career.student_verifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1", [principal.userId]))[0] ?? null };
        },
      });

      app.post("/v1/career/verification", {
        schema: { tags: ["career"], summary: "Request academic verification" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ institution: z.string().min(2).max(160), studentId: z.string().max(60).optional(), email: z.string().trim().email() }), req.body);
          const academic = /\.edu(\.|$)/i.test(input.email);
          const id = newId("ver");
          await db.query("INSERT INTO career.student_verifications (id, user_id, institution, student_id, email, status, verified_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
            [id, principal.userId, input.institution, input.studentId ?? null, input.email, academic ? "verified" : "pending", academic ? new Date().toISOString() : null]);
          reply.code(201);
          return { id, status: academic ? "verified" : "pending" };
        },
      });

      app.get("/v1/career/roadmap", {
        schema: { tags: ["career"], summary: "My graduation roadmap" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const passport = (await db.query<any>("SELECT expected_graduation FROM career.passports WHERE user_id = $1", [principal.userId]))[0];
          const achievements = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM career.achievements WHERE user_id = $1", [principal.userId]);
          const milestones = await db.query<{ key: string; label: string; status: string }>("SELECT key, label, status FROM career.milestones WHERE user_id = $1 ORDER BY weight DESC", [principal.userId]);
          const days = passport?.expected_graduation ? Math.ceil((new Date(passport.expected_graduation).getTime() - Date.now()) / 86_400_000) : null;
          const steps = [
            { key: "achievements", label: "Add a project, internship or award", status: (achievements[0]?.n ?? 0) > 0 ? "done" : "pending" },
            ...milestones.map((milestone) => ({ key: milestone.key, label: milestone.label, status: milestone.status })),
          ];
          return { daysToGraduation: days, steps };
        },
      });

      app.get("/v1/career/passport/qr.svg", {
        schema: { tags: ["career"], summary: "QR code for my shareable passport" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          await ensurePassport(principal.userId);
          let rows = await db.query<any>("SELECT share_token FROM career.passports WHERE user_id = $1", [principal.userId]);
          let token = rows[0]?.share_token;
          if (!token) {
            token = newId("psp");
            await db.query("UPDATE career.passports SET share_token = $2 WHERE user_id = $1", [principal.userId, token]);
          }
          const base = process.env.PUBLIC_WEB_URL ?? "https://jobs.dexxabyte.com";
          const svg = await QRCode.toString(base + "/passport/" + token, { type: "svg", margin: 1, width: 240 });
          reply.type("image/svg+xml").header("cache-control", "no-store");
          return svg;
        },
      });

      app.get("/v1/career/passport.pdf", {
        schema: { tags: ["career"], summary: "Download my career passport as PDF" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const passport = (await db.query<any>("SELECT * FROM career.passports WHERE user_id = $1", [principal.userId]))[0] ?? {};
          const milestones = await db.query<any>("SELECT label, status FROM career.milestones WHERE user_id = $1 ORDER BY weight DESC", [principal.userId]);
          const achievements = await db.query<any>("SELECT kind, title, organisation, year FROM career.achievements WHERE user_id = $1 ORDER BY year DESC NULLS LAST", [principal.userId]);
          const lines: CvLine[] = [
            { text: "Career Passport", size: 22, bold: true },
            { text: passport.institution_name ?? "Student", size: 12, gap: 4 },
            { text: (passport.programme ?? "") + (passport.level ? " · Level " + passport.level : ""), size: 10, gap: 2 },
            { text: passport.expected_graduation ? "Expected graduation: " + new Date(passport.expected_graduation).toLocaleDateString("en-GB") : "", size: 10, gap: 2 },
            { text: "Readiness: " + (passport.readiness ?? 0) + "%", size: 10, gap: 10, rule: true },
            { text: "Milestones", size: 14, bold: true, gap: 8 },
            ...milestones.map((milestone: any) => ({ text: "- " + milestone.label + " (" + milestone.status + ")", size: 10, gap: 2 })),
            { text: "Projects and experience", size: 14, bold: true, gap: 10 },
            ...(achievements.length ? achievements.map((item: any) => ({ text: "- " + item.title + (item.organisation ? " · " + item.organisation : "") + (item.year ? " (" + item.year + ")" : ""), size: 10, gap: 2 })) : [{ text: "No achievements added yet.", size: 10, gap: 2 }]),
          ];
          reply.header("content-type", "application/pdf").header("content-disposition", 'attachment; filename="career-passport.pdf"');
          return reply.send(buildCvPdf(lines));
        },
      });

      app.post("/v1/career/graduate", {
        schema: { tags: ["career"], summary: "Transition from student to alumnus" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          await ensurePassport(principal.userId);
          await db.query("UPDATE career.passports SET level = 'alumni', alumni = true, graduated_at = COALESCE(graduated_at, now()) WHERE user_id = $1", [principal.userId]);
          return { alumni: true, graduatedAt: new Date().toISOString() };
        },
      });

      app.get("/v1/career/history", {
        schema: { tags: ["career"], summary: "Lifetime passport timeline" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const [achievements, milestones, passport, assessments] = await Promise.all([
            db.query<any>("SELECT id, kind AS type, title, organisation, created_at FROM career.achievements WHERE user_id = $1", [principal.userId]),
            db.query<any>("SELECT key, label, completed_at FROM career.milestones WHERE user_id = $1 AND completed_at IS NOT NULL", [principal.userId]),
            db.query<any>("SELECT created_at, graduated_at FROM career.passports WHERE user_id = $1", [principal.userId]),
            db.query<any>("SELECT id, kind AS type, score, created_at FROM career.assessments WHERE user_id = $1", [principal.userId]),
          ]);
          const events = [
            ...achievements.map((item: any) => ({ id: item.id, type: item.type, title: item.title, detail: item.organisation, at: item.created_at })),
            ...milestones.map((item: any) => ({ id: "ms_" + item.key, type: "milestone", title: item.label, detail: null, at: item.completed_at })),
            ...assessments.map((item: any) => ({ id: item.id, type: "assessment", title: "Career assessment", detail: item.score + "%", at: item.created_at })),
            ...(passport[0]?.graduated_at ? [{ id: "graduation", type: "graduation", title: "Graduated", detail: null, at: passport[0].graduated_at }] : []),
          ].filter((event) => event.at).sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
          return { events };
        },
      });

      app.get("/v1/career/reminders", {
        schema: { tags: ["career"], summary: "Upcoming passport reminders" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const passport = (await db.query<any>("SELECT expected_graduation FROM career.passports WHERE user_id = $1", [principal.userId]))[0];
          const pending = await db.query<{ label: string }>("SELECT label FROM career.milestones WHERE user_id = $1 AND status <> 'done' ORDER BY weight DESC LIMIT 5", [principal.userId]);
          const days = passport?.expected_graduation ? Math.ceil((new Date(passport.expected_graduation).getTime() - Date.now()) / 86_400_000) : null;
          const reminders: Array<{ kind: string; label: string }> = [];
          if (days !== null && days > 0 && days <= 180) reminders.push({ kind: "graduation", label: "Graduation in " + days + " days — finish your readiness milestones" });
          for (const milestone of pending) reminders.push({ kind: "milestone", label: "Complete: " + milestone.label });
          return { reminders };
        },
      });

      app.get("/v1/career/assessments", {
        schema: { tags: ["career"], summary: "My career assessments" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          return { assessments: await db.query("SELECT id, kind, score, created_at FROM career.assessments WHERE user_id = $1 ORDER BY created_at DESC", [principal.userId]) };
        },
      });

      app.post("/v1/career/assessments", {
        schema: { tags: ["career"], summary: "Take a readiness assessment" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ answers: z.array(z.number().int().min(1).max(5)).min(5).max(10) }), req.body);
          const score = Math.round((input.answers.reduce((sum, value) => sum + value, 0) / (input.answers.length * 5)) * 100);
          const id = newId("asm");
          await db.query("INSERT INTO career.assessments (id, user_id, score, answers) VALUES ($1,$2,$3,$4::jsonb)", [id, principal.userId, score, JSON.stringify(input.answers)]);
          reply.code(201);
          return { id, score };
        },
      });

      app.get("/v1/events", {
        schema: { tags: ["events"], summary: "Upcoming career events", security: [] },
        handler: async () => ({ events: await db.query("SELECT id, title, slug, type, description, location, virtual_url, starts_at, ends_at, capacity, (SELECT count(*)::int FROM career.event_registrations r WHERE r.event_id = career.events.id) AS registrations FROM career.events WHERE status = 'published' AND starts_at > now() ORDER BY starts_at LIMIT 50") }),
      });

      app.get("/v1/events/:slug", {
        schema: { tags: ["events"], summary: "Event detail", security: [] },
        handler: async (req) => {
          const rows = await db.query<any>("SELECT * FROM career.events WHERE slug = $1 AND status = 'published'", [(req.params as any).slug]);
          if (!rows[0]) throw notFound("Event not found");
          const sessions = await db.query("SELECT id, title, speaker, starts_at, ends_at FROM career.event_sessions WHERE event_id = $1 ORDER BY starts_at", [rows[0].id]);
          const booths = await db.query("SELECT id, name, description, url FROM career.event_booths WHERE event_id = $1 ORDER BY name", [rows[0].id]);
          return { event: rows[0], sessions, booths };
        },
      });

      app.get("/v1/org/events", {
        schema: { tags: ["events"], summary: "My organisation events" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          if (!principal.organisationId) return { events: [] };
          return { events: await db.query("SELECT id, title, slug, type, starts_at, status, capacity FROM career.events WHERE organisation_id = $1 ORDER BY starts_at DESC", [principal.organisationId]) };
        },
      });

      app.post("/v1/org/events", {
        schema: { tags: ["events"], summary: "Create a career event" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          if (!principal.organisationId) throw forbidden("Organisation required");
          const input = parse(z.object({ title: z.string().min(3).max(160), type: z.enum(["job_fair", "webinar", "campus", "meetup"]).default("job_fair"), description: z.string().max(5000).optional(), location: z.string().max(200).optional(), virtualUrl: z.string().url().max(500).optional(), startsAt: z.string(), endsAt: z.string().optional(), capacity: z.number().int().positive().optional(), price: z.number().int().min(0).default(0), currency: z.string().length(3).default("NGN") }), req.body);
          const slug = input.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + Date.now().toString(36);
          const id = newId("evt");
          await db.query("INSERT INTO career.events (id, organisation_id, title, slug, type, description, location, virtual_url, starts_at, ends_at, capacity, created_by, price, currency) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)",
            [id, principal.organisationId, input.title, slug, input.type, input.description ?? null, input.location ?? null, input.virtualUrl ?? null, input.startsAt, input.endsAt ?? null, input.capacity ?? null, principal.userId, input.price, input.currency.toUpperCase()]);
          reply.code(201);
          return { id, slug };
        },
      });

            app.post("/v1/org/events/:id/sessions", {
        schema: { tags: ["events"], summary: "Add an agenda session" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ title: z.string().min(2).max(160), speaker: z.string().max(120).optional(), startsAt: z.string(), endsAt: z.string().optional() }), req.body);
          const ev = await db.query<any>("SELECT id FROM career.events WHERE id = $1 AND organisation_id = $2", [(req.params as any).id, principal.organisationId]);
          if (!ev[0]) throw notFound("Event not found");
          const id = newId("ses");
          await db.query("INSERT INTO career.event_sessions (id, event_id, title, speaker, starts_at, ends_at) VALUES ($1,$2,$3,$4,$5,$6)", [id, ev[0].id, input.title, input.speaker ?? null, input.startsAt, input.endsAt ?? null]);
          reply.code(201);
          return { id };
        },
      });

      app.post("/v1/org/events/:id/booths", {
        schema: { tags: ["events"], summary: "Add an exhibitor booth" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ name: z.string().min(2).max(160), description: z.string().max(2000).optional(), url: z.string().url().max(500).optional() }), req.body);
          const ev = await db.query<any>("SELECT id FROM career.events WHERE id = $1 AND organisation_id = $2", [(req.params as any).id, principal.organisationId]);
          if (!ev[0]) throw notFound("Event not found");
          const id = newId("bth");
          await db.query("INSERT INTO career.event_booths (id, event_id, name, description, url) VALUES ($1,$2,$3,$4,$5)", [id, ev[0].id, input.name, input.description ?? null, input.url ?? null]);
          reply.code(201);
          return { id };
        },
      });

app.post("/v1/events/:id/feedback", {
        schema: { tags: ["events"], summary: "Rate an event" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ rating: z.number().int().min(1).max(5), comment: z.string().max(2000).optional() }), req.body);
          const reg = await db.query("SELECT 1 FROM career.event_registrations WHERE event_id = $1 AND user_id = $2", [(req.params as any).id, principal.userId]);
          if (!reg[0]) throw forbidden("Register before giving feedback");
          await db.query("INSERT INTO career.event_feedback (id, event_id, user_id, rating, comment) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (event_id, user_id) DO UPDATE SET rating = $4, comment = $5", [newId("efb"), (req.params as any).id, principal.userId, input.rating, input.comment ?? null]);
          return { recorded: true };
        },
      });

      app.get("/v1/org/events/:id/feedback", {
        schema: { tags: ["events"], summary: "Event feedback" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const ev = await db.query<any>("SELECT id FROM career.events WHERE id = $1 AND organisation_id = $2", [(req.params as any).id, principal.organisationId]);
          if (!ev[0]) throw notFound("Event not found");
          const rows = await db.query<any>("SELECT count(*)::int AS responses, round(avg(rating)::numeric, 2) AS average FROM career.event_feedback WHERE event_id = $1", [ev[0].id]);
          return rows[0] ?? {};
        },
      });

      app.post("/v1/org/events/:id/remind", {
        schema: { tags: ["events"], summary: "Send event reminders" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const ev = await db.query<any>("SELECT id, title, starts_at FROM career.events WHERE id = $1 AND organisation_id = $2", [(req.params as any).id, principal.organisationId]);
          if (!ev[0]) throw notFound("Event not found");
          const registrations = await db.query<any>("SELECT user_id FROM career.event_registrations WHERE event_id = $1", [ev[0].id]);
          const notificationsUrl = optionalEnv("NOTIFICATIONS_URL") ?? "http://127.0.0.1:4009";
          const secret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
          let sent = 0;
          for (const registration of registrations) {
            const res = await fetch(notificationsUrl + "/v1/internal/notifications", { method: "POST", headers: { "content-type": "application/json", "x-internal-secret": secret }, body: JSON.stringify({ userId: registration.user_id, title: "Reminder: " + ev[0].title, body: "Your event starts " + new Date(ev[0].starts_at).toUTCString() }) }).catch(() => null);
            if (res?.ok) sent += 1;
          }
          return { registrations: registrations.length, sent };
        },
      });

      app.post("/v1/events/:id/register", {
        schema: { tags: ["events"], summary: "Register for an event" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const rows = await db.query<any>("SELECT capacity, price, currency, (SELECT count(*)::int FROM career.event_registrations r WHERE r.event_id = career.events.id) AS count FROM career.events WHERE id = $1", [(req.params as any).id]);
          if (!rows[0]) throw notFound("Event not found");
          if (rows[0].capacity && rows[0].count >= rows[0].capacity) throw badRequest("Event is full");
          let paymentId: string | null = null;
          if (Number(rows[0].price ?? 0) > 0) {
            const billingUrl = optionalEnv("BILLING_URL") ?? "http://127.0.0.1:4010";
            const secret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
            const payment = await fetch(billingUrl + "/v1/billing/internal/ticket-payment", { method: "POST", headers: { "content-type": "application/json", "x-internal-secret": secret }, body: JSON.stringify({ userId: principal.userId, amount: Number(rows[0].price), currency: rows[0].currency ?? "NGN", reference: "event:" + rows[0].id + ":" + principal.userId }) }).catch(() => null);
            if (!payment?.ok) throw badRequest("Payment could not be completed");
            paymentId = (await payment.json().catch(() => ({}))).id ?? null;
          }
          const ticketCode = "EVT-" + randomToken(8).toUpperCase();
          await db.query("INSERT INTO career.event_registrations (event_id, user_id, ticket_code, paid, payment_id) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (event_id, user_id) DO NOTHING", [(req.params as any).id, principal.userId, ticketCode, Number(rows[0].price ?? 0) === 0 || Boolean(paymentId), paymentId]);
          reply.code(201);
          return { registered: true, ticketCode, paid: Number(rows[0].price ?? 0) === 0 || Boolean(paymentId) };
        },
      });

      app.put("/v1/career/plan", {
        schema: { tags: ["career"], summary: "Save a personalised career plan" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({
            stage: z.enum(["year_1", "year_2", "penultimate", "final_year", "first_year_after", "first_five_years"]),
            goals: z.array(z.object({ title: z.string().max(160), due: z.string().optional(), done: z.boolean().default(false) })).max(20),
          }), req.body);
          await db.query(
            "INSERT INTO career.career_plans (id, user_id, stage, goals) VALUES ($1,$2,$3,$4::jsonb) " +
              "ON CONFLICT (id) DO UPDATE SET goals = $4::jsonb, updated_at = now()",
            [newId("plan"), principal.userId, input.stage, JSON.stringify(input.goals)],
          );
          return { ok: true };
        },
      });
    },
  });
  service.app.log.info("career ready");
}

main().catch((err) => { log.error({ err }, "career failed to start"); process.exit(1); });
