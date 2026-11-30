import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";
import { buildCvPdf, type CvLine } from "@dexxa/kernel";
import {
  audit, authHelpers, clientIp, conflict, createDatabase, createService, createTokenVerifier,
  emitEvent, envInt, forbidden, loadDotEnv, newId, notFound, optionalEnv, parse, registerInbox,
  requirePermission, runMigrations, sharedTablesSQL, startOutboxPublisher, createLogger, badRequest, unprocessable,
  backgroundWorkersEnabled,
} from "@dexxa/kernel";
import { CreateApplicationInput } from "@dexxa/contracts";
import { createHash } from "node:crypto";

loadDotEnv();
const log = createLogger("ats");
const PORT = envInt("ATS_PORT", 4006);
const SCHEMA = "ats";
const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "migrations");

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  submitted: ["screening", "shortlisted", "rejected", "talent_pool"],
  screening: ["shortlisted", "rejected", "talent_pool"],
  shortlisted: ["interview", "assessment", "rejected", "offer"],
  assessment: ["interview", "rejected"],
  interview: ["offer", "rejected", "shortlisted"],
  offer: ["hired", "rejected"],
  talent_pool: ["screening", "rejected"],
};

const StatusInput = z.object({
  status: z.enum(["screening", "shortlisted", "assessment", "interview", "offer", "hired", "rejected", "talent_pool"]),
  note: z.string().max(2000).optional(),
  rejectionReason: z.string().max(500).optional(),
});

const InterviewInput = z.object({
  applicationId: z.string().min(3),
  scheduledAt: z.string().datetime(),
  durationMinutes: z.number().int().min(15).max(480).default(45),
  mode: z.enum(["video", "phone", "onsite"]).default("video"),
  location: z.string().max(500).optional(),
  provider: z.enum(["dexxa_meet", "google_meet", "teams", "zoom", "in_person"]).optional(),
  interviewerIds: z.array(z.string()).max(10).default([]),
  notes: z.string().max(2000).optional(),
});

const OfferInput = z.object({
  applicationId: z.string().min(3),
  salary: z.number().int().nonnegative().optional(),
  currency: z.string().length(3).optional(),
  period: z.enum(["year", "month", "hour"]).default("year"),
  startDate: z.string().optional(),
  expiresAt: z.string().datetime().optional(),
  notes: z.string().max(2000).optional(),
});

const OfferDecision = z.object({ decision: z.enum(["accepted", "declined"]) });

async function main() {
  const db = await createDatabase({ service: SCHEMA, dataDir: path.resolve("var/data/ats") });
  await runMigrations(db, migrationsDir, SCHEMA);
  await db.exec(sharedTablesSQL(SCHEMA));

  const issuer = optionalEnv("JWT_ISSUER") ?? "http://127.0.0.1:4001";
  const identityUrl = optionalEnv("IDENTITY_URL") ?? "http://127.0.0.1:4001";
  const jobsUrl = optionalEnv("JOBS_URL") ?? "http://127.0.0.1:4003";
  const candidatesUrl = optionalEnv("CANDIDATES_URL") ?? "http://127.0.0.1:4005";
  const internalSecret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
  const busUrl = optionalEnv("BUS_URL") ?? "http://127.0.0.1:4011";
  const verifier = createTokenVerifier({ issuer, jwksUrl: identityUrl + "/.well-known/jwks.json" });
  const publisher = startOutboxPublisher({ db, schema: SCHEMA, service: SCHEMA, busUrl, secret: internalSecret });

  async function fetchJob(jobId: string) {
    try {
      const res = await fetch(jobsUrl + "/v1/jobs/" + jobId);
      if (!res.ok) return null;
      const body = (await res.json()) as any;
      return body.job;
    } catch (err) {
      log.warn({ err, jobId }, "jobs service unavailable");
      return null;
    }
  }

  async function candidateCard(userId: string) {
    try {
      const res = await fetch(candidatesUrl + "/v1/internal/candidates/" + userId, {
        headers: { "x-internal-secret": internalSecret },
      });
      if (!res.ok) return { userId, headline: null, slug: null, skills: [] };
      const body = (await res.json()) as any;
      return { userId, headline: body.profile?.headline ?? null, slug: body.profile?.slug ?? null, skills: body.skills ?? [] };
    } catch {
      return { userId, headline: null, slug: null, skills: [] };
    }
  }

  const service = await createService({
    name: "ats",
    version: "1.0.0",
    port: PORT,
    description: "Applications, recruitment pipeline, interviews, offers and hiring analytics.",
    checks: [{ name: "database", check: () => db.ping() }],
    onShutdown: async () => { publisher.stop(); await db.close(); },
    register: async (app) => {
      const helpers = authHelpers(verifier);

      registerInbox(app, {
        db, schema: SCHEMA, secret: internalSecret, service: SCHEMA,
        handlers: {
          "job.closed": async (evt) => {
            await db.query(
              "UPDATE ats.applications SET status = 'rejected', rejection_reason = 'Vacancy closed', updated_at = now() " +
                "WHERE job_id = $1 AND status IN ('submitted','screening','shortlisted','talent_pool')",
              [evt.payload.jobId],
            );
          },
        },
      });

      app.get("/v1/admin/ads/attribution", {
        schema: { tags: ["ats"], summary: "Applications attributed to ad campaigns" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "analytics.read");
          const rows = await db.query<any>("SELECT source, count(*)::int AS applications FROM ats.applications WHERE source IS NOT NULL AND source <> 'direct' GROUP BY source ORDER BY applications DESC LIMIT 100");
          return { attribution: rows };
        },
      });

      app.post("/v1/applications", {
        schema: { tags: ["applications"], summary: "Apply to a job" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const input = parse(CreateApplicationInput, req.body);
          const job = await fetchJob(input.jobId);
          if (!job) throw notFound("Job not found or no longer available");
          if (job.status !== "published") throw badRequest("This vacancy is not accepting applications");
          if (job.applicationMode === "external") throw unprocessable("This employer collects applications on their own site", "external_application");

          const existing = await db.query<{ id: string }>(
            "SELECT id FROM ats.applications WHERE job_id = $1 AND candidate_id = $2", [input.jobId, principal.userId],
          );
          if (existing[0]) throw conflict("You have already applied to this role", "duplicate_application");

          const id = newId("app");
          await db.transaction(async (tx) => {
            await tx.query(
              "INSERT INTO ats.applications (id, job_id, job_title, organisation_id, tenant_id, candidate_id, cover_letter, " +
                "resume_document_id, answers, source, status, stage) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,'submitted','applied')",
              [id, input.jobId, job.title, job.organisationId, null, principal.userId,
               input.coverLetter ?? null, input.resumeDocumentId ?? null, JSON.stringify(input.answers), input.source ?? "direct"],
            );
            await tx.query(
              "INSERT INTO ats.application_status_history (id, application_id, from_status, to_status, changed_by) " +
                "VALUES ($1,$2,NULL,'submitted',$3)",
              [newId("ash"), id, principal.userId],
            );
            await emitEvent(tx, SCHEMA, SCHEMA, {
              type: "application.submitted", aggregateType: "application", aggregateId: id,
              traceId: req.id,
              payload: {
                applicationId: id, jobId: input.jobId, jobTitle: job.title,
                organisationId: job.organisationId, candidateId: principal.userId,
              },
            });
          });
          await audit(db, SCHEMA, {
            actorId: principal.userId, action: "application.submitted", resourceType: "application",
            resourceId: id, requestId: req.id, ip: clientIp(req.headers as any, req.ip),
          });
          reply.code(201);
          return { application: { id, status: "submitted" } };
        },
      });

      app.get("/v1/applications/me", {
        schema: { tags: ["applications"], summary: "My applications" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query(
            "SELECT id, job_id, job_title, organisation_id, status, stage, created_at, updated_at, status_changed_at " +
              "FROM ats.applications WHERE candidate_id = $1 ORDER BY created_at DESC LIMIT 100",
            [principal.userId],
          );
          return { applications: rows };
        },
      });

      app.get("/v1/applications/:id", {
        schema: { tags: ["applications"], summary: "Application detail with history" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const { id } = req.params as { id: string };
          const rows = await db.query<any>("SELECT * FROM ats.applications WHERE id = $1", [id]);
          const application = rows[0];
          if (!application) throw notFound("Application not found");
          const isOwner = application.candidate_id === principal.userId;
          const isEmployer = application.organisation_id === principal.organisationId;
          const isAdmin = principal.permissions.includes("*");
          if (!isOwner && !isEmployer && !isAdmin) throw forbidden("Not permitted");
          const history = await db.query(
            "SELECT from_status, to_status, note, created_at FROM ats.application_status_history WHERE application_id = $1 ORDER BY created_at", [id],
          );
          const interviews = isOwner || isEmployer
            ? await db.query("SELECT id, scheduled_at, duration_minutes, mode, location, provider, status FROM ats.interviews WHERE application_id = $1 ORDER BY scheduled_at", [id])
            : [];
          return { application, history, interviews };
        },
      });

      app.post("/v1/applications/:id/withdraw", {
        schema: { tags: ["applications"], summary: "Withdraw an application" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const { id } = req.params as { id: string };
          const rows = await db.query<any>("SELECT candidate_id, status FROM ats.applications WHERE id = $1", [id]);
          if (!rows[0]) throw notFound("Application not found");
          if (rows[0].candidate_id !== principal.userId) throw forbidden("Not your application");
          if (["hired", "rejected", "withdrawn"].includes(rows[0].status)) throw badRequest("This application can no longer be withdrawn");
          await db.transaction(async (tx) => {
            await tx.query("UPDATE ats.applications SET status = 'withdrawn', stage = 'withdrawn', updated_at = now(), status_changed_at = now() WHERE id = $1", [id]);
            await tx.query(
              "INSERT INTO ats.application_status_history (id, application_id, from_status, to_status, changed_by) VALUES ($1,$2,$3,'withdrawn',$4)",
              [newId("ash"), id, rows[0].status, principal.userId],
            );
          });
          return { status: "withdrawn" };
        },
      });

      app.get("/v1/org/applications", {
        schema: { tags: ["ats"], summary: "Applications for the organisation's vacancies" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          if (!principal.organisationId) return { applications: [] };
          const q = req.query as { jobId?: string; status?: string; limit?: string };
          const rows = await db.query<any>(
            "SELECT id, job_id, job_title, candidate_id, status, stage, rating, source, created_at, updated_at " +
              "FROM ats.applications WHERE organisation_id = $1 AND ($2::text IS NULL OR job_id = $2) " +
              "AND ($3::text IS NULL OR status = $3) ORDER BY created_at DESC LIMIT $4",
            [principal.organisationId, q.jobId ?? null, q.status ?? null, Math.min(Number(q.limit) || 100, 200)],
          );
          const enriched = await Promise.all(rows.map(async (r) => ({ ...r, candidate: await candidateCard(r.candidate_id) })));
          return { applications: enriched };
        },
      });

      app.get("/v1/org/pipeline/summary", {
        schema: { tags: ["ats"], summary: "Pipeline counts by status" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          if (!principal.organisationId) return { stages: [] };
          const rows = await db.query<any>(
            "SELECT status, count(*)::int AS count FROM ats.applications WHERE organisation_id = $1 GROUP BY status",
            [principal.organisationId],
          );
          return { stages: rows };
        },
      });

      app.patch("/v1/applications/:id/status", {
        schema: { tags: ["ats"], summary: "Move a candidate through the pipeline" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.write");
          const { id } = req.params as { id: string };
          const input = parse(StatusInput, req.body);
          const rows = await db.query<any>("SELECT * FROM ats.applications WHERE id = $1", [id]);
          const application = rows[0];
          if (!application) throw notFound("Application not found");
          if (application.organisation_id !== principal.organisationId) throw forbidden("Not your organisation's application");
          const allowed = ALLOWED_TRANSITIONS[application.status] ?? [];
          if (!allowed.includes(input.status)) {
            throw unprocessable("Cannot move from " + application.status + " to " + input.status, "invalid_transition");
          }

          await db.transaction(async (tx) => {
            await tx.query(
              "UPDATE ats.applications SET status = $2, stage = $2, rejection_reason = COALESCE($3, rejection_reason), " +
                "updated_at = now(), status_changed_at = now() WHERE id = $1",
              [id, input.status, input.rejectionReason ?? null],
            );
            await tx.query(
              "INSERT INTO ats.application_status_history (id, application_id, from_status, to_status, changed_by, note) " +
                "VALUES ($1,$2,$3,$4,$5,$6)",
              [newId("ash"), id, application.status, input.status, principal.userId, input.note ?? null],
            );
            if (["shortlisted", "rejected", "offer", "hired"].includes(input.status)) {
              await emitEvent(tx, SCHEMA, SCHEMA, {
                type: "application." + (input.status === "hired" ? "hired" : input.status),
                aggregateType: "application", aggregateId: id, traceId: req.id,
                payload: {
                  applicationId: id, jobId: application.job_id, jobTitle: application.job_title,
                  organisationId: application.organisation_id, candidateId: application.candidate_id,
                  status: input.status, rejectionReason: input.rejectionReason ?? null,
                },
              });
            }
          });
          await audit(db, SCHEMA, {
            actorId: principal.userId, action: "application.status_changed", resourceType: "application",
            resourceId: id, requestId: req.id, metadata: { from: application.status, to: input.status },
          });
          return { status: input.status };
        },
      });

      const STAGE_FLOW: Record<string, string[]> = {
        applied: ["screening", "rejected", "withdrawn"],
        screening: ["interview", "rejected", "withdrawn"],
        interview: ["offer", "rejected", "withdrawn"],
        offer: ["hired", "rejected", "withdrawn"],
        hired: [], rejected: [], withdrawn: [],
      };

      async function stageTransition(principal: any, application: any, toStage: string, reason: string | null) {
        const from = application.stage;
        if (!(STAGE_FLOW[from] ?? []).includes(toStage)) {
          throw badRequest("Cannot move from " + from + " to " + toStage);
        }
        await db.transaction(async (tx) => {
          await tx.query(
            "UPDATE ats.applications SET stage = $2, status = $2, rejection_reason = CASE WHEN $2 = 'rejected' THEN $3 ELSE rejection_reason END, " +
              "status_changed_at = now(), updated_at = now() WHERE id = $1",
            [application.id, toStage, reason ?? null],
          );
          await tx.query(
            "INSERT INTO ats.stage_events (id, application_id, from_stage, to_stage, actor_id, reason) VALUES ($1,$2,$3,$4,$5,$6)",
            [newId("sev"), application.id, from, toStage, principal.userId, reason ?? null],
          );
          await emitEvent(tx, SCHEMA, SCHEMA, {
            type: "application.stage_changed", aggregateType: "application", aggregateId: application.id,
            payload: { applicationId: application.id, candidateId: application.candidate_id, jobId: application.job_id, from, to: toStage, organisationId: application.organisation_id },
          });
        });
        const rules = await db.query<any>(
          "SELECT * FROM ats.automation_rules WHERE organisation_id = $1 AND enabled = true AND trigger = 'stage_changed'",
          [application.organisation_id],
        );
        for (const rule of rules) {
          const config = rule.config ?? {};
          if (config.from && config.from !== from) continue;
          if (config.to && config.to !== toStage) continue;
          if (config.addTag) {
            await db.query(
              "INSERT INTO ats.candidate_tags (organisation_id, candidate_id, tag, created_by) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING",
              [application.organisation_id, application.candidate_id, String(config.addTag), principal.userId],
            );
          }
        }
      }

      app.post("/v1/org/applications/:id/stage", {
        schema: { tags: ["ats"], summary: "Move an application through the pipeline" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.write");
          const input = parse(z.object({ stage: z.enum(["screening", "interview", "offer", "hired", "rejected", "withdrawn"]), reason: z.string().max(300).optional() }), req.body);
          const rows = await db.query<any>("SELECT * FROM ats.applications WHERE id = $1", [(req.params as any).id]);
          const application = rows[0];
          if (!application) throw notFound("Application not found");
          if (application.organisation_id !== principal.organisationId) throw forbidden("Not your organisation's application");
          await stageTransition(principal, application, input.stage, input.reason ?? null);
          return { id: application.id, stage: input.stage };
        },
      });

      app.post("/v1/org/applications/:id/reject", {
        schema: { tags: ["ats"], summary: "Reject with a reason" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.write");
          const input = parse(z.object({ reason: z.string().min(3).max(300) }), req.body);
          const rows = await db.query<any>("SELECT * FROM ats.applications WHERE id = $1", [(req.params as any).id]);
          const application = rows[0];
          if (!application) throw notFound("Application not found");
          if (application.organisation_id !== principal.organisationId) throw forbidden("Not your application");
          if (application.stage === "rejected") throw badRequest("Already rejected");
          await stageTransition(principal, application, "rejected", input.reason);
          return { id: application.id, stage: "rejected", reason: input.reason };
        },
      });

      app.post("/v1/org/applications/bulk", {
        schema: { tags: ["ats"], summary: "Bulk stage, reject or tag actions" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.write");
          const input = parse(z.object({
            ids: z.array(z.string()).min(1).max(100),
            action: z.enum(["stage", "reject", "tag"]),
            stage: z.enum(["screening", "interview", "offer", "hired", "rejected", "withdrawn"]).optional(),
            reason: z.string().max(300).optional(),
            tag: z.string().min(1).max(60).optional(),
          }), req.body);
          const results: Array<{ id: string; ok: boolean; error?: string }> = [];
          for (const id of input.ids) {
            try {
              const rows = await db.query<any>("SELECT * FROM ats.applications WHERE id = $1 AND organisation_id = $2", [id, principal.organisationId]);
              const application = rows[0];
              if (!application) throw notFound("Not found");
              if (input.action === "tag") {
                if (!input.tag) throw badRequest("tag required");
                await db.query("INSERT INTO ats.candidate_tags (organisation_id, candidate_id, tag, created_by) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING",
                  [principal.organisationId, application.candidate_id, input.tag, principal.userId]);
              } else {
                const target = input.action === "reject" ? "rejected" : input.stage;
                if (!target) throw badRequest("stage required");
                await stageTransition(principal, application, target, input.reason ?? null);
              }
              results.push({ id, ok: true });
            } catch (error) {
              results.push({ id, ok: false, error: (error as Error).message });
            }
          }
          reply.code(207);
          return { results, succeeded: results.filter((result) => result.ok).length, failed: results.filter((result) => !result.ok).length };
        },
      });

      app.get("/v1/org/applications/:id/detail", {
        schema: { tags: ["ats"], summary: "Application detail with timeline, scorecards and onboarding" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          const rows = await db.query<any>("SELECT * FROM ats.applications WHERE id = $1 AND organisation_id = $2", [(req.params as any).id, principal.organisationId]);
          if (!rows[0]) throw notFound("Application not found");
          const [events, scorecards, tasks, tags] = await Promise.all([
            db.query("SELECT from_stage, to_stage, reason, created_at FROM ats.stage_events WHERE application_id = $1 ORDER BY created_at", [rows[0].id]),
            db.query("SELECT * FROM ats.scorecards WHERE application_id = $1 ORDER BY created_at DESC", [rows[0].id]),
            db.query("SELECT * FROM ats.onboarding_tasks WHERE application_id = $1 ORDER BY created_at", [rows[0].id]),
            db.query("SELECT tag FROM ats.candidate_tags WHERE organisation_id = $1 AND candidate_id = $2", [principal.organisationId, rows[0].candidate_id]),
          ]);
          return { application: rows[0], timeline: events, scorecards, onboarding: tasks, tags };
        },
      });

      app.get("/v1/org/talent-pools", {
        schema: { tags: ["ats"], summary: "Talent pools" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          const rows = await db.query(
            "SELECT p.id, p.name, p.description, p.created_at, (SELECT count(*)::int FROM ats.talent_pool_members m WHERE m.pool_id = p.id) AS members " +
              "FROM ats.talent_pools p WHERE p.organisation_id = $1 ORDER BY p.created_at DESC", [principal.organisationId]);
          return { pools: rows };
        },
      });

      app.post("/v1/org/talent-pools", {
        schema: { tags: ["ats"], summary: "Create a talent pool" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.write");
          const input = parse(z.object({ name: z.string().min(2).max(80), description: z.string().max(400).optional() }), req.body);
          const id = newId("pool");
          await db.query("INSERT INTO ats.talent_pools (id, organisation_id, name, description, created_by) VALUES ($1,$2,$3,$4,$5)",
            [id, principal.organisationId, input.name, input.description ?? null, principal.userId]);
          reply.code(201);
          return { id, name: input.name };
        },
      });

      app.post("/v1/org/talent-pools/:id/members", {
        schema: { tags: ["ats"], summary: "Add a candidate to a pool" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.write");
          const input = parse(z.object({ candidateId: z.string() }), req.body);
          const pools = await db.query<any>("SELECT id FROM ats.talent_pools WHERE id = $1 AND organisation_id = $2", [(req.params as any).id, principal.organisationId]);
          if (!pools[0]) throw notFound("Pool not found");
          await db.query("INSERT INTO ats.talent_pool_members (pool_id, candidate_id, added_by) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",
            [pools[0].id, input.candidateId, principal.userId]);
          reply.code(201);
          return { poolId: pools[0].id, candidateId: input.candidateId };
        },
      });

      app.get("/v1/org/talent-pools/:id/members", {
        schema: { tags: ["ats"], summary: "Pool members" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          const pools = await db.query<any>("SELECT id FROM ats.talent_pools WHERE id = $1 AND organisation_id = $2", [(req.params as any).id, principal.organisationId]);
          if (!pools[0]) throw notFound("Pool not found");
          return { members: await db.query("SELECT candidate_id, created_at FROM ats.talent_pool_members WHERE pool_id = $1", [pools[0].id]) };
        },
      });

      app.post("/v1/org/candidates/:candidateId/tags", {
        schema: { tags: ["ats"], summary: "Tag a candidate" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.write");
          const input = parse(z.object({ tag: z.string().min(1).max(60) }), req.body);
          await db.query("INSERT INTO ats.candidate_tags (organisation_id, candidate_id, tag, created_by) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING",
            [principal.organisationId, (req.params as any).candidateId, input.tag, principal.userId]);
          reply.code(201);
          return { candidateId: (req.params as any).candidateId, tag: input.tag };
        },
      });

      app.post("/v1/org/applications/:id/scorecards", {
        schema: { tags: ["ats"], summary: "Submit an interview scorecard" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.interview");
          const rows = await db.query<any>("SELECT * FROM ats.applications WHERE id = $1 AND organisation_id = $2", [(req.params as any).id, principal.organisationId]);
          if (!rows[0]) throw notFound("Application not found");
          const input = parse(z.object({
            stage: z.string().min(2).max(40),
            scores: z.record(z.number().min(1).max(5)),
            recommendation: z.enum(["strong_hire", "hire", "no_hire", "strong_no_hire"]),
            notes: z.string().max(3000).optional(),
          }), req.body);
          const id = newId("score");
          await db.query(
            "INSERT INTO ats.scorecards (id, application_id, organisation_id, interviewer_id, stage, scores, recommendation, notes) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8)",
            [id, rows[0].id, principal.organisationId, principal.userId, input.stage, JSON.stringify(input.scores), input.recommendation, input.notes ?? null]);
          reply.code(201);
          return { id };
        },
      });

      app.get("/v1/org/automation-rules", {
        schema: { tags: ["ats"], summary: "Pipeline automation rules" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          return { rules: await db.query("SELECT id, name, trigger, config, enabled, created_at FROM ats.automation_rules WHERE organisation_id = $1 ORDER BY created_at DESC", [principal.organisationId]) };
        },
      });

      app.post("/v1/org/automation-rules", {
        schema: { tags: ["ats"], summary: "Create an automation rule" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.write");
          const input = parse(z.object({
            name: z.string().min(2).max(80), trigger: z.enum(["stage_changed"]).default("stage_changed"),
            config: z.object({ from: z.string().optional(), to: z.string().optional(), addTag: z.string().max(60).optional() }).default({}),
            enabled: z.boolean().default(true),
          }), req.body);
          const id = newId("rule");
          await db.query("INSERT INTO ats.automation_rules (id, organisation_id, name, trigger, config, enabled, created_by) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7)",
            [id, principal.organisationId, input.name, input.trigger, JSON.stringify(input.config), input.enabled, principal.userId]);
          reply.code(201);
          return { id };
        },
      });

      app.get("/v1/admin/analytics/funnel", {
        schema: { tags: ["ats"], summary: "Platform-wide hiring funnel" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "analytics.read");
          const rows = await db.query<any>("SELECT status, count(*)::int AS count FROM ats.applications GROUP BY status");
          const counts: Record<string, number> = { submitted: 0, screening: 0, shortlisted: 0, interview: 0, offer: 0, hired: 0, rejected: 0, withdrawn: 0 };
          for (const row of rows) { const key = row.status === "applied" ? "submitted" : row.status; if (key in counts) counts[key] = row.count; }
          const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
          const reachedScreening = counts.screening + counts.shortlisted + counts.interview + counts.offer + counts.hired;
          const reachedShortlist = counts.shortlisted + counts.interview + counts.offer + counts.hired;
          const reachedInterview = counts.interview + counts.offer + counts.hired;
          const reachedOffer = counts.offer + counts.hired;
          const rate = (to: number, from: number) => (from ? Math.round((to / from) * 1000) / 10 : 0);
          return {
            total,
            counts,
            conversion: {
              submittedToScreening: rate(reachedScreening, total),
              screeningToShortlist: rate(reachedShortlist, reachedScreening),
              shortlistToInterview: rate(reachedInterview, reachedShortlist),
              interviewToOffer: rate(reachedOffer, reachedInterview),
              offerToHire: rate(counts.hired, reachedOffer),
              overallHireRate: rate(counts.hired, total),
            },
            stages: [
              { stage: "submitted", label: "Applied", count: counts.submitted, cumulative: total },
              { stage: "screening", label: "Screening", count: counts.screening, cumulative: reachedScreening },
              { stage: "shortlisted", label: "Shortlisted", count: counts.shortlisted, cumulative: reachedShortlist },
              { stage: "interview", label: "Interview", count: counts.interview, cumulative: reachedInterview },
              { stage: "offer", label: "Offer", count: counts.offer, cumulative: reachedOffer },
              { stage: "hired", label: "Hired", count: counts.hired, cumulative: counts.hired },
            ],
          };
        },
      });

      app.get("/v1/org/analytics/funnel", {
        schema: { tags: ["ats"], summary: "Recruitment funnel analytics" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "analytics.read");
          if (!principal.organisationId) return { counts: {}, total: 0, conversion: {}, stages: [], jobs: [] };
          const rows = await db.query<any>(
            "SELECT status, count(*)::int AS count FROM ats.applications WHERE organisation_id = $1 GROUP BY status",
            [principal.organisationId],
          );
          const byJobRows = await db.query<any>(
            "SELECT job_id, status, count(*)::int AS count FROM ats.applications WHERE organisation_id = $1 GROUP BY job_id, status",
            [principal.organisationId],
          );
          const counts: Record<string, number> = { submitted: 0, screening: 0, shortlisted: 0, interview: 0, offer: 0, hired: 0, rejected: 0, withdrawn: 0 };
          for (const row of rows) {
            const key = row.status === "applied" ? "submitted" : row.status;
            if (key in counts) counts[key] = row.count;
          }
          const total = counts.submitted + counts.screening + counts.shortlisted + counts.interview + counts.offer + counts.hired + counts.rejected + counts.withdrawn;
          const rate = (to: number, from: number) => (from ? Math.round((to / from) * 1000) / 10 : 0);
          const reachedScreening = counts.screening + counts.shortlisted + counts.interview + counts.offer + counts.hired;
          const reachedShortlisted = counts.shortlisted + counts.interview + counts.offer + counts.hired;
          const reachedInterview = counts.interview + counts.offer + counts.hired;
          const reachedOffer = counts.offer + counts.hired;
          const conversion = {
            submittedToScreening: rate(reachedScreening, total),
            screeningToShortlist: rate(reachedShortlisted, reachedScreening),
            shortlistToInterview: rate(reachedInterview, reachedShortlisted),
            interviewToOffer: rate(reachedOffer, reachedInterview),
            offerToHire: rate(counts.hired, reachedOffer),
            overallHireRate: rate(counts.hired, total),
          };
          const stages = [
            { stage: "submitted", label: "Applied", count: counts.submitted, cumulative: total },
            { stage: "screening", label: "Screening", count: counts.screening, cumulative: reachedScreening },
            { stage: "shortlisted", label: "Shortlisted", count: counts.shortlisted, cumulative: reachedShortlisted },
            { stage: "interview", label: "Interview", count: counts.interview, cumulative: reachedInterview },
            { stage: "offer", label: "Offer", count: counts.offer, cumulative: reachedOffer },
            { stage: "hired", label: "Hired", count: counts.hired, cumulative: counts.hired },
          ];
          const byJob = new Map<string, Record<string, number>>();
          for (const row of byJobRows) {
            const key = row.status === "applied" ? "submitted" : row.status;
            if (!byJob.has(row.job_id)) byJob.set(row.job_id, {});
            byJob.get(row.job_id)![key] = row.count;
          }
          const jobs = [...byJob.entries()].map(([jobId, jobCounts]) => {
            const jobTotal = Object.values(jobCounts).reduce((sum, value) => sum + value, 0);
            return {
              jobId,
              total: jobTotal,
              counts: jobCounts,
              shortlisted: (jobCounts.shortlisted ?? 0) + (jobCounts.interview ?? 0) + (jobCounts.offer ?? 0) + (jobCounts.hired ?? 0),
              interviews: (jobCounts.interview ?? 0) + (jobCounts.offer ?? 0) + (jobCounts.hired ?? 0),
              offers: (jobCounts.offer ?? 0) + (jobCounts.hired ?? 0),
              hires: jobCounts.hired ?? 0,
            };
          }).sort((a, b) => b.total - a.total);
          return { counts, total, conversion, stages, jobs };
        },
      });

      app.post("/v1/org/applications/:id/onboarding/tasks", {
        schema: { tags: ["ats"], summary: "Add an onboarding task" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.write");
          const rows = await db.query<any>("SELECT id FROM ats.applications WHERE id = $1 AND organisation_id = $2", [(req.params as any).id, principal.organisationId]);
          if (!rows[0]) throw notFound("Application not found");
          const input = parse(z.object({ title: z.string().min(2).max(160), dueAt: z.string().datetime().optional() }), req.body);
          const id = newId("task");
          await db.query("INSERT INTO ats.onboarding_tasks (id, application_id, organisation_id, title, due_at) VALUES ($1,$2,$3,$4,$5)",
            [id, rows[0].id, principal.organisationId, input.title, input.dueAt ?? null]);
          reply.code(201);
          return { id };
        },
      });

      app.post("/v1/org/onboarding/tasks/:id/done", {
        schema: { tags: ["ats"], summary: "Complete an onboarding task" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.write");
          await db.query("UPDATE ats.onboarding_tasks SET done = true WHERE id = $1 AND organisation_id = $2", [(req.params as any).id, principal.organisationId]);
          return { id: (req.params as any).id, done: true };
        },
      });

      app.get("/v1/applications/drafts/:jobId", {
        schema: { tags: ["applications"], summary: "Load my draft for a job" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query("SELECT step, payload, updated_at FROM ats.application_drafts WHERE candidate_id = $1 AND job_id = $2",
            [principal.userId, (req.params as any).jobId]);
          return { draft: rows[0] ?? null };
        },
      });

      app.put("/v1/applications/drafts/:jobId", {
        schema: { tags: ["applications"], summary: "Autosave an application draft" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({
            step: z.number().int().min(1).max(6).default(1),
            payload: z.record(z.unknown()).default({}),
          }), req.body);
          await db.query(
            "INSERT INTO ats.application_drafts (candidate_id, job_id, step, payload, updated_at) VALUES ($1,$2,$3,$4::jsonb, now()) " +
              "ON CONFLICT (candidate_id, job_id) DO UPDATE SET step = $3, payload = $4::jsonb, updated_at = now()",
            [principal.userId, (req.params as any).jobId, input.step, JSON.stringify(input.payload)],
          );
          return { saved: true, step: input.step };
        },
      });

      app.delete("/v1/applications/drafts/:jobId", {
        schema: { tags: ["applications"], summary: "Discard my draft" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          await db.query("DELETE FROM ats.application_drafts WHERE candidate_id = $1 AND job_id = $2", [principal.userId, (req.params as any).jobId]);
          return { discarded: true };
        },
      });

      app.get("/v1/applications/:id/timeline", {
        schema: { tags: ["applications"], summary: "Candidate-visible application timeline" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query<any>("SELECT * FROM ats.applications WHERE id = $1 AND candidate_id = $2", [(req.params as any).id, principal.userId]);
          const application = rows[0];
          if (!application) throw notFound("Application not found");
          const [events, interviews] = await Promise.all([
            db.query("SELECT from_stage, to_stage, reason, created_at FROM ats.stage_events WHERE application_id = $1 ORDER BY created_at", [application.id]),
            db.query("SELECT id, scheduled_at, mode, candidate_response, proposed_at FROM ats.interviews WHERE application_id = $1 ORDER BY scheduled_at", [application.id]),
          ]);
          return {
            application: { id: application.id, jobTitle: application.job_title, stage: application.stage, status: application.status, rejectionReason: application.rejection_reason, updatedAt: application.updated_at },
            timeline: events, interviews,
          };
        },
      });

      app.patch("/v1/applications/:id", {
        schema: { tags: ["applications"], summary: "Amend an application before a decision" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query<any>("SELECT * FROM ats.applications WHERE id = $1 AND candidate_id = $2", [(req.params as any).id, principal.userId]);
          const application = rows[0];
          if (!application) throw notFound("Application not found");
          if (["hired", "rejected", "withdrawn"].includes(application.stage)) throw badRequest("This application can no longer be amended");
          const input = parse(z.object({
            coverLetter: z.string().max(8000).optional(),
            answers: z.array(z.object({ questionId: z.string(), value: z.union([z.string(), z.number(), z.boolean()]) })).max(20).optional(),
          }), req.body);
          if (input.coverLetter === undefined && input.answers === undefined) return { id: application.id, updated: false };
          await db.query("UPDATE ats.applications SET cover_letter = COALESCE($2, cover_letter), answers = COALESCE($3::jsonb, answers), updated_at = now() WHERE id = $1",
            [application.id, input.coverLetter ?? null, input.answers ? JSON.stringify(input.answers) : null]);
          return { id: application.id, updated: true };
        },
      });

      app.get("/v1/applications/:id/attachments", {
        schema: { tags: ["applications"], summary: "Attachments on an application" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query<any>("SELECT * FROM ats.applications WHERE id = $1 AND candidate_id = $2", [(req.params as any).id, principal.userId]);
          if (!rows[0]) throw notFound("Application not found");
          return { attachments: await db.query("SELECT id, document_id, label, created_at FROM ats.application_attachments WHERE application_id = $1", [rows[0].id]) };
        },
      });

      app.post("/v1/applications/:id/attachments", {
        schema: { tags: ["applications"], summary: "Attach a document to my application" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const rows = await db.query<any>("SELECT * FROM ats.applications WHERE id = $1 AND candidate_id = $2", [(req.params as any).id, principal.userId]);
          if (!rows[0]) throw notFound("Application not found");
          const input = parse(z.object({ documentId: z.string().min(2).max(80), label: z.string().max(120).optional() }), req.body);
          const id = newId("att");
          await db.query("INSERT INTO ats.application_attachments (id, application_id, document_id, label) VALUES ($1,$2,$3,$4)",
            [id, rows[0].id, input.documentId, input.label ?? null]);
          reply.code(201);
          return { id };
        },
      });

      app.post("/v1/interviews/:id/respond", {
        schema: { tags: ["interviews"], summary: "Accept, reschedule or cancel an interview" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({
            action: z.enum(["accept", "reschedule", "cancel"]),
            proposedAt: z.string().datetime().optional(),
          }), req.body);
          const rows = await db.query<any>(
            "SELECT i.* FROM ats.interviews i JOIN ats.applications a ON a.id = i.application_id WHERE i.id = $1 AND a.candidate_id = $2",
            [(req.params as any).id, principal.userId],
          );
          if (!rows[0]) throw notFound("Interview not found");
          await db.query("UPDATE ats.interviews SET candidate_response = $2, proposed_at = $3 WHERE id = $1",
            [rows[0].id, input.action === "accept" ? "accepted" : input.action === "cancel" ? "cancelled" : "reschedule_requested", input.proposedAt ?? null]);
          return { id: rows[0].id, response: input.action };
        },
      });

      app.get("/v1/applications/me/export", {
        schema: { tags: ["applications"], summary: "Export my applications as CSV" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const rows = await db.query<any>("SELECT job_title, organisation_id, stage, status, source, created_at, updated_at FROM ats.applications WHERE candidate_id = $1 ORDER BY created_at DESC", [principal.userId]);
          const header = "job_title,organisation_id,stage,status,source,created_at,updated_at";
          const csv = [header, ...rows.map((row) => [row.job_title, row.organisation_id, row.stage, row.status, row.source, new Date(row.created_at).toISOString(), new Date(row.updated_at).toISOString()].map((value) => '"' + String(value).replace(/"/g, '""') + '"').join(","))].join("\n");
          reply.header("content-type", "text/csv; charset=utf-8").header("content-disposition", 'attachment; filename="applications.csv"');
          return reply.send(csv);
        },
      });

      app.post("/v1/applications/:id/feedback-request", {
        schema: { tags: ["applications"], summary: "Request rejection feedback" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const rows = await db.query<any>("SELECT * FROM ats.applications WHERE id = $1 AND candidate_id = $2", [(req.params as any).id, principal.userId]);
          if (!rows[0]) throw notFound("Application not found");
          const input = parse(z.object({ message: z.string().max(1000).optional() }), req.body);
          const id = newId("fb");
          await db.query("INSERT INTO ats.feedback_requests (id, application_id, candidate_id, message) VALUES ($1,$2,$3,$4)",
            [id, rows[0].id, principal.userId, input.message ?? null]);
          reply.code(201);
          return { id, status: "open" };
        },
      });

      async function ownApplication(principal: any, id: string) {
        const rows = await db.query<any>("SELECT * FROM ats.applications WHERE id = $1 AND candidate_id = $2", [id, principal.userId]);
        if (!rows[0]) throw notFound("Application not found");
        return rows[0];
      }

      app.post("/v1/applications/:id/reminders", {
        schema: { tags: ["applications"], summary: "Schedule a deadline or follow-up reminder" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const application = await ownApplication(principal, (req.params as any).id);
          const input = parse(z.object({
            dueAt: z.string().datetime(), kind: z.enum(["deadline", "follow_up", "interview"]).default("follow_up"),
          }), req.body);
          const id = newId("rem");
          await db.query("INSERT INTO ats.application_reminders (id, application_id, candidate_id, kind, due_at) VALUES ($1,$2,$3,$4,$5)",
            [id, application.id, principal.userId, input.kind, input.dueAt]);
          reply.code(201);
          return { id, dueAt: input.dueAt };
        },
      });

      app.get("/v1/applications/:id/reminders", {
        schema: { tags: ["applications"], summary: "My reminders for an application" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const application = await ownApplication(principal, (req.params as any).id);
          return { reminders: await db.query("SELECT id, kind, due_at, sent_at FROM ats.application_reminders WHERE application_id = $1 ORDER BY due_at", [application.id]) };
        },
      });

      app.get("/v1/applications/:id/messages", {
        schema: { tags: ["applications"], summary: "Message thread for an application" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query<any>("SELECT * FROM ats.applications WHERE id = $1", [(req.params as any).id]);
          const application = rows[0];
          if (!application) throw notFound("Application not found");
          const isCandidate = application.candidate_id === principal.userId;
          const isEmployer = application.organisation_id === principal.organisationId;
          if (!isCandidate && !isEmployer) throw forbidden("Not your application");
          const threads = await db.query<any>("SELECT * FROM ats.message_threads WHERE application_id = $1", [application.id]);
          const thread = threads[0];
          if (!thread) return { threadId: null, messages: [] };
          await db.query("UPDATE ats.messages SET read_at = now() WHERE thread_id = $1 AND sender_id <> $2 AND read_at IS NULL", [thread.id, principal.userId]);
          return { threadId: thread.id, messages: await db.query("SELECT id, sender_id, sender_role, body, read_at, created_at FROM ats.messages WHERE thread_id = $1 ORDER BY created_at", [thread.id]) };
        },
      });

      app.post("/v1/applications/:id/messages", {
        schema: { tags: ["applications"], summary: "Send a message about an application" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const rows = await db.query<any>("SELECT * FROM ats.applications WHERE id = $1", [(req.params as any).id]);
          const application = rows[0];
          if (!application) throw notFound("Application not found");
          const isCandidate = application.candidate_id === principal.userId;
          const isEmployer = application.organisation_id === principal.organisationId;
          if (!isCandidate && !isEmployer) throw forbidden("Not your application");
          const input = parse(z.object({ body: z.string().min(1).max(4000) }), req.body);
          let threads = await db.query<any>("SELECT * FROM ats.message_threads WHERE application_id = $1", [application.id]);
          if (!threads[0]) {
            const threadId = newId("thr");
            await db.query("INSERT INTO ats.message_threads (id, application_id, organisation_id, candidate_id) VALUES ($1,$2,$3,$4)",
              [threadId, application.id, application.organisation_id, application.candidate_id]);
            threads = [{ id: threadId }];
          }
          const id = newId("msg");
          await db.query("INSERT INTO ats.messages (id, thread_id, sender_id, sender_role, body) VALUES ($1,$2,$3,$4,$5)",
            [id, threads[0].id, principal.userId, isCandidate ? "candidate" : "employer", input.body]);
          await emitEvent(db, SCHEMA, SCHEMA, {
            type: "application.message.sent", aggregateType: "application", aggregateId: application.id,
            payload: { applicationId: application.id, candidateId: application.candidate_id, organisationId: application.organisation_id, from: isCandidate ? "candidate" : "employer", body: input.body },
          });
          reply.code(201);
          return { id, threadId: threads[0].id };
        },
      });

      app.get("/v1/applications/:id/notes", {
        schema: { tags: ["applications"], summary: "Private organiser notes" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const application = await ownApplication(principal, (req.params as any).id);
          return { notes: await db.query("SELECT id, body, created_at FROM ats.application_notes WHERE application_id = $1 AND candidate_id = $2 ORDER BY created_at DESC", [application.id, principal.userId]) };
        },
      });

      app.post("/v1/applications/:id/notes", {
        schema: { tags: ["applications"], summary: "Add a private organiser note" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const application = await ownApplication(principal, (req.params as any).id);
          const input = parse(z.object({ body: z.string().min(1).max(2000) }), req.body);
          const id = newId("note");
          await db.query("INSERT INTO ats.application_notes (id, application_id, candidate_id, body) VALUES ($1,$2,$3,$4)",
            [id, application.id, principal.userId, input.body]);
          reply.code(201);
          return { id };
        },
      });

      app.post("/v1/applications/:id/negotiate", {
        schema: { tags: ["applications"], summary: "Request a salary negotiation" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const application = await ownApplication(principal, (req.params as any).id);
          const input = parse(z.object({
            message: z.string().min(5).max(2000), proposedSalary: z.number().int().positive().optional(),
            currency: z.string().length(3).optional(),
          }), req.body);
          const id = newId("neg");
          await db.query("INSERT INTO ats.offer_negotiations (id, application_id, candidate_id, message, proposed_salary, currency) VALUES ($1,$2,$3,$4,$5,$6)",
            [id, application.id, principal.userId, input.message, input.proposedSalary ?? null, input.currency?.toUpperCase() ?? null]);
          await emitEvent(db, SCHEMA, SCHEMA, {
            type: "offer.negotiation.requested", aggregateType: "application", aggregateId: application.id,
            payload: { applicationId: application.id, organisationId: application.organisation_id, candidateId: principal.userId, proposedSalary: input.proposedSalary ?? null },
          });
          reply.code(201);
          return { id };
        },
      });

      app.get("/v1/applications/me/offers", {
        schema: { tags: ["applications"], summary: "Compare my offers" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const offers = await db.query<any>(
            "SELECT o.id, o.application_id, a.job_title, a.organisation_id, o.salary, o.currency, o.period, o.start_date, o.status, o.expires_at, o.notes " +
              "FROM ats.offers o JOIN ats.applications a ON a.id = o.application_id WHERE a.candidate_id = $1 ORDER BY o.created_at DESC",
            [principal.userId],
          );
          return { offers };
        },
      });

      app.get("/v1/applications/privacy", {
        schema: { tags: ["applications"], summary: "My application privacy settings" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query("SELECT hide_from_search, retain_documents, allow_feedback FROM ats.application_privacy WHERE candidate_id = $1", [principal.userId]);
          return { privacy: rows[0] ?? { hide_from_search: false, retain_documents: true, allow_feedback: true } };
        },
      });

      app.put("/v1/applications/privacy", {
        schema: { tags: ["applications"], summary: "Update application privacy settings" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({
            hideFromSearch: z.boolean().default(false), retainDocuments: z.boolean().default(true), allowFeedback: z.boolean().default(true),
          }), req.body);
          await db.query(
            "INSERT INTO ats.application_privacy (candidate_id, hide_from_search, retain_documents, allow_feedback) VALUES ($1,$2,$3,$4) " +
              "ON CONFLICT (candidate_id) DO UPDATE SET hide_from_search = $2, retain_documents = $3, allow_feedback = $4, updated_at = now()",
            [principal.userId, input.hideFromSearch, input.retainDocuments, input.allowFeedback]);
          return { ok: true };
        },
      });

      app.get("/v1/applications/external", {
        schema: { tags: ["applications"], summary: "External applications tracked manually" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          return { applications: await db.query("SELECT * FROM ats.external_applications WHERE candidate_id = $1 ORDER BY applied_at DESC", [principal.userId]) };
        },
      });

      app.post("/v1/applications/external", {
        schema: { tags: ["applications"], summary: "Track an external application" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({
            company: z.string().min(1).max(160), title: z.string().min(1).max(160),
            url: z.string().url().max(500).optional(), status: z.enum(["applied", "screening", "interview", "offer", "rejected", "withdrawn"]).default("applied"),
            appliedAt: z.string().date().optional(), notes: z.string().max(1000).optional(),
          }), req.body);
          const id = newId("ext");
          await db.query("INSERT INTO ats.external_applications (id, candidate_id, company, title, url, status, applied_at, notes) VALUES ($1,$2,$3,$4,$5,$6,COALESCE($7::date, current_date),$8)",
            [id, principal.userId, input.company, input.title, input.url ?? null, input.status, input.appliedAt ?? null, input.notes ?? null]);
          reply.code(201);
          return { id };
        },
      });

      app.post("/v1/org/applications/:id/assessments", {
        schema: { tags: ["ats"], summary: "Assign an assessment" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.write");
          const rows = await db.query<any>("SELECT id FROM ats.applications WHERE id = $1 AND organisation_id = $2", [(req.params as any).id, principal.organisationId]);
          if (!rows[0]) throw notFound("Application not found");
          const input = parse(z.object({ title: z.string().min(2).max(160), instructions: z.string().max(4000).optional(), dueAt: z.string().datetime().optional() }), req.body);
          const id = newId("asmt");
          await db.query("INSERT INTO ats.assessments (id, application_id, organisation_id, title, instructions, due_at) VALUES ($1,$2,$3,$4,$5,$6)",
            [id, rows[0].id, principal.organisationId, input.title, input.instructions ?? null, input.dueAt ?? null]);
          reply.code(201);
          return { id };
        },
      });

      app.get("/v1/applications/:id/assessments", {
        schema: { tags: ["applications"], summary: "My assessments" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const application = await ownApplication(principal, (req.params as any).id);
          return { assessments: await db.query("SELECT id, title, instructions, due_at, status, score FROM ats.assessments WHERE application_id = $1", [application.id]) };
        },
      });

      app.post("/v1/applications/:id/assessments/:assessmentId/submit", {
        schema: { tags: ["applications"], summary: "Submit an assessment" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const application = await ownApplication(principal, (req.params as any).id);
          const input = parse(z.object({ submission: z.string().min(1).max(20000) }), req.body);
          await db.query("UPDATE ats.assessments SET submission = $2, status = 'submitted' WHERE id = $1 AND application_id = $3",
            [(req.params as any).assessmentId, input.submission, application.id]);
          return { submitted: true };
        },
      });

      app.get("/v1/org/offer-templates", {
        schema: { tags: ["ats"], summary: "Offer templates" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          return { templates: await db.query("SELECT id, name, salary, currency, period, terms, version, active FROM ats.offer_templates WHERE organisation_id = $1 ORDER BY created_at DESC", [principal.organisationId]) };
        },
      });

      app.post("/v1/org/offer-templates", {
        schema: { tags: ["ats"], summary: "Create an offer template" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.offer");
          const input = parse(z.object({
            name: z.string().min(2).max(80), salary: z.number().int().positive().optional(),
            currency: z.string().length(3).optional(), period: z.string().max(20).default("year"), terms: z.string().max(8000).optional(),
          }), req.body);
          const id = newId("otpl");
          await db.query("INSERT INTO ats.offer_templates (id, organisation_id, name, salary, currency, period, terms, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
            [id, principal.organisationId, input.name, input.salary ?? null, input.currency?.toUpperCase() ?? null, input.period, input.terms ?? null, principal.userId]);
          reply.code(201);
          return { id };
        },
      });

      app.post("/v1/applications/:id/eeo", {
        schema: { tags: ["applications"], summary: "Submit voluntary diversity information" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const application = await ownApplication(principal, (req.params as any).id);
          const input = parse(z.object({
            gender: z.string().max(40).optional(), disability: z.string().max(40).optional(),
            veteran: z.string().max(40).optional(), ethnicity: z.string().max(60).optional(),
          }), req.body);
          await db.query(
            "INSERT INTO ats.application_eeo (application_id, gender, disability, veteran, ethnicity) VALUES ($1,$2,$3,$4,$5) " +
              "ON CONFLICT (application_id) DO UPDATE SET gender = $2, disability = $3, veteran = $4, ethnicity = $5",
            [application.id, input.gender ?? null, input.disability ?? null, input.veteran ?? null, input.ethnicity ?? null]);
          return { ok: true };
        },
      });

      app.get("/v1/org/analytics/diversity", {
        schema: { tags: ["ats"], summary: "Aggregated diversity report (privacy-thresholded)" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "analytics.read");
          const rows = await db.query<any>(
            "SELECT e.gender, e.disability, count(*)::int AS count FROM ats.application_eeo e JOIN ats.applications a ON a.id = e.application_id " +
              "WHERE a.organisation_id = $1 GROUP BY e.gender, e.disability", [principal.organisationId]);
          const total = rows.reduce((sum, row) => sum + row.count, 0);
          if (total < 5) return { suppressed: true, sampleSize: total, minimumSample: 5 };
          return { suppressed: false, sampleSize: total, breakdown: rows };
        },
      });

      app.get("/v1/org/sla", {
        schema: { tags: ["ats"], summary: "Stage SLA configuration" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          return { sla: await db.query("SELECT stage, hours FROM ats.stage_sla WHERE organisation_id = $1", [principal.organisationId]) };
        },
      });

      app.put("/v1/org/sla", {
        schema: { tags: ["ats"], summary: "Set stage SLA hours" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.write");
          const input = parse(z.object({ stage: z.enum(["applied", "screening", "interview", "offer"]), hours: z.number().int().min(1).max(720) }), req.body);
          await db.query("INSERT INTO ats.stage_sla (organisation_id, stage, hours) VALUES ($1,$2,$3) ON CONFLICT (organisation_id, stage) DO UPDATE SET hours = $3, updated_at = now()",
            [principal.organisationId, input.stage, input.hours]);
          return { stage: input.stage, hours: input.hours };
        },
      });

      app.get("/v1/org/sla/breaches", {
        schema: { tags: ["ats"], summary: "Applications breaching stage SLAs" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          const rows = await db.query<any>(
            "SELECT a.id, a.job_title, a.stage, a.status_changed_at, s.hours, " +
              "floor(extract(epoch from now() - a.status_changed_at) / 3600)::int AS hours_in_stage " +
              "FROM ats.applications a JOIN ats.stage_sla s ON s.organisation_id = a.organisation_id AND s.stage = a.stage " +
              "WHERE a.organisation_id = $1 AND a.stage NOT IN ('hired','rejected','withdrawn') " +
              "AND extract(epoch from now() - a.status_changed_at) / 3600 > s.hours ORDER BY hours_in_stage DESC",
            [principal.organisationId]);
          return { breaches: rows };
        },
      });

      app.post("/v1/applications/:id/erasure", {
        schema: { tags: ["applications"], summary: "Request erasure of application data" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const application = await ownApplication(principal, (req.params as any).id);
          const id = newId("era");
          await db.query("INSERT INTO ats.erasure_requests (id, application_id, candidate_id) VALUES ($1,$2,$3)", [id, application.id, principal.userId]);
          reply.code(201);
          return { id, status: "pending" };
        },
      });

      app.post("/v1/org/erasure/:id/complete", {
        schema: { tags: ["ats"], summary: "Complete an erasure request" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.write");
          const rows = await db.query<any>("SELECT * FROM ats.erasure_requests WHERE id = $1", [(req.params as any).id]);
          if (!rows[0]) throw notFound("Erasure request not found");
          await db.transaction(async (tx) => {
            if (rows[0].application_id) {
              await tx.query("UPDATE ats.applications SET cover_letter = NULL, answers = '[]'::jsonb, resume_document_id = NULL WHERE id = $1", [rows[0].application_id]);
              await tx.query("DELETE FROM ats.application_eeo WHERE application_id = $1", [rows[0].application_id]);
              await tx.query("DELETE FROM ats.application_attachments WHERE application_id = $1", [rows[0].application_id]);
            }
            await tx.query("UPDATE ats.erasure_requests SET status = 'completed', completed_at = now() WHERE id = $1", [rows[0].id]);
          });
          return { id: rows[0].id, status: "completed" };
        },
      });

      app.get("/v1/interviews/:id/ics", {
        schema: { tags: ["interviews"], summary: "Download an interview calendar invite" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const rows = await db.query<any>(
            "SELECT i.*, a.candidate_id, a.organisation_id, a.job_title FROM ats.interviews i JOIN ats.applications a ON a.id = i.application_id WHERE i.id = $1",
            [(req.params as any).id],
          );
          const interview = rows[0];
          if (!interview) throw notFound("Interview not found");
          if (interview.candidate_id !== principal.userId && interview.organisation_id !== principal.organisationId) throw forbidden("Not your interview");
          const stamp = (value: string) => new Date(value).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
          const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Dexxa Jobs OS//EN", "BEGIN:VEVENT",
            "UID:" + interview.id + "@dexxa", "DTSTAMP:" + stamp(new Date().toISOString()),
            "DTSTART:" + stamp(interview.scheduled_at), "SUMMARY:Interview — " + interview.job_title,
            "DESCRIPTION:Dexxa Jobs OS interview (" + (interview.mode ?? "video") + ")", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
          reply.header("content-type", "text/calendar; charset=utf-8").header("content-disposition", 'attachment; filename="interview.ics"');
          return reply.send(ics);
        },
      });

      app.post("/v1/offers/:id/sign", {
        schema: { tags: ["offers"], summary: "Sign and accept an offer electronically" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ name: z.string().min(2).max(160) }), req.body);
          const rows = await db.query<any>(
            "SELECT o.*, a.candidate_id FROM ats.offers o JOIN ats.applications a ON a.id = o.application_id WHERE o.id = $1",
            [(req.params as any).id],
          );
          const offer = rows[0];
          if (!offer) throw notFound("Offer not found");
          if (offer.candidate_id !== principal.userId) throw forbidden("Not your offer");
          if (offer.signed_at) throw badRequest("Offer already signed");
          const hash = createHash("sha256").update([offer.id, input.name, new Date().toISOString()].join("|")).digest("hex");
          await db.transaction(async (tx) => {
            await tx.query("UPDATE ats.offers SET status = 'accepted', signed_by_name = $2, signature_hash = $3, signed_at = now(), responded_at = now() WHERE id = $1",
              [offer.id, input.name, hash]);
            await tx.query("UPDATE ats.applications SET stage = 'hired', status = 'hired', status_changed_at = now(), updated_at = now() WHERE id = $1", [offer.application_id]);
            await emitEvent(tx, SCHEMA, SCHEMA, {
              type: "offer.accepted", aggregateType: "offer", aggregateId: offer.id,
              payload: { offerId: offer.id, applicationId: offer.application_id, candidateId: offer.candidate_id, organisationId: offer.organisation_id, signedBy: input.name },
            });
          });
          return { id: offer.id, status: "accepted", signature: hash.slice(0, 16) };
        },
      });

      app.get("/v1/interviews/me", {
        schema: { tags: ["interviews"], summary: "My upcoming interviews" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query(
            "SELECT i.id, i.scheduled_at, i.mode, i.meeting_url, i.candidate_response, a.job_title, a.organisation_id FROM ats.interviews i " +
              "JOIN ats.applications a ON a.id = i.application_id WHERE a.candidate_id = $1 AND i.scheduled_at >= now() - interval '1 day' ORDER BY i.scheduled_at",
            [principal.userId],
          );
          return { interviews: rows };
        },
      });

      app.get("/v1/applications/me/assessments", {
        schema: { tags: ["applications"], summary: "My assessments across applications" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query(
            "SELECT s.id, s.title, s.due_at, s.status, s.score, a.job_title, a.id AS application_id FROM ats.assessments s " +
              "JOIN ats.applications a ON a.id = s.application_id WHERE a.candidate_id = $1 AND s.status <> 'submitted' ORDER BY s.due_at NULLS LAST",
            [principal.userId],
          );
          return { assessments: rows };
        },
      });

      app.get("/v1/applications/me/messages", {
        schema: { tags: ["applications"], summary: "My application message threads" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query(
            "SELECT t.id AS thread_id, t.application_id, a.job_title, " +
              "(SELECT count(*)::int FROM ats.messages m WHERE m.thread_id = t.id AND m.read_at IS NULL AND m.sender_role <> 'candidate') AS unread, " +
              "(SELECT body FROM ats.messages m WHERE m.thread_id = t.id ORDER BY created_at DESC LIMIT 1) AS last_message, " +
              "(SELECT created_at FROM ats.messages m WHERE m.thread_id = t.id ORDER BY created_at DESC LIMIT 1) AS last_at " +
              "FROM ats.message_threads t JOIN ats.applications a ON a.id = t.application_id WHERE t.candidate_id = $1 ORDER BY last_at DESC NULLS LAST",
            [principal.userId],
          );
          return { threads: rows };
        },
      });

      app.post("/v1/org/invitations", {
        schema: { tags: ["ats"], summary: "Invite a candidate to apply" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.write");
          const input = parse(z.object({ candidateId: z.string().min(2), jobId: z.string().optional(), jobTitle: z.string().min(2).max(160), message: z.string().max(1000).optional() }), req.body);
          const id = newId("inv");
          await db.query("INSERT INTO ats.recruiter_invitations (id, organisation_id, candidate_id, job_id, job_title, message, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7)",
            [id, principal.organisationId, input.candidateId, input.jobId ?? null, input.jobTitle, input.message ?? null, principal.userId]);
          reply.code(201);
          return { id };
        },
      });

      app.get("/v1/org/invitations", {
        schema: { tags: ["ats"], summary: "Invitations sent by my organisation" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          return { invitations: await db.query("SELECT id, candidate_id, job_id, job_title, message, status, created_at FROM ats.recruiter_invitations WHERE organisation_id = $1 ORDER BY created_at DESC", [principal.organisationId]) };
        },
      });

      app.get("/v1/invitations/me", {
        schema: { tags: ["invitations"], summary: "My recruiter invitations" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          return { invitations: await db.query("SELECT id, organisation_id, job_id, job_title, message, status, created_at FROM ats.recruiter_invitations WHERE candidate_id = $1 ORDER BY created_at DESC", [principal.userId]) };
        },
      });

      app.post("/v1/invitations/:id/respond", {
        schema: { tags: ["invitations"], summary: "Accept or decline an invitation" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ action: z.enum(["accept", "decline"]) }), req.body);
          const rows = await db.query<any>("SELECT * FROM ats.recruiter_invitations WHERE id = $1 AND candidate_id = $2", [(req.params as any).id, principal.userId]);
          const invitation = rows[0];
          if (!invitation) throw notFound("Invitation not found");
          if (invitation.status !== "pending") throw badRequest("Invitation already answered");
          await db.transaction(async (tx) => {
            await tx.query("UPDATE ats.recruiter_invitations SET status = $2, responded_at = now() WHERE id = $1", [invitation.id, input.action === "accept" ? "accepted" : "declined"]);
            if (input.action === "accept" && invitation.job_id) {
              await tx.query(
                "INSERT INTO ats.applications (id, job_id, job_title, organisation_id, candidate_id, status, stage, source, cover_letter) " +
                  "VALUES ($1,$2,$3,$4,$5,'submitted','applied','invitation',$6) ON CONFLICT (job_id, candidate_id) DO NOTHING",
                [newId("app"), invitation.job_id, invitation.job_title, invitation.organisation_id, principal.userId, "Application via recruiter invitation"],
              );
              await emitEvent(tx, SCHEMA, SCHEMA, {
                type: "application.submitted", aggregateType: "application", aggregateId: invitation.job_id,
                payload: { jobId: invitation.job_id, candidateId: principal.userId, organisationId: invitation.organisation_id, jobTitle: invitation.job_title, source: "invitation" },
              });
            }
          });
          return { id: invitation.id, status: input.action === "accept" ? "accepted" : "declined" };
        },
      });

      app.get("/v1/org/interviews", {
        schema: { tags: ["interviews"], summary: "Organisation interviews" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          const rows = await db.query(
            "SELECT i.id, i.scheduled_at, i.duration_minutes, i.mode, i.location, i.meeting_url, i.candidate_response, a.job_title, a.candidate_id, " +
              "(SELECT count(*)::int FROM ats.interview_feedback f WHERE f.interview_id = i.id) AS feedback_count " +
              "FROM ats.interviews i JOIN ats.applications a ON a.id = i.application_id WHERE i.organisation_id = $1 ORDER BY i.scheduled_at DESC LIMIT 100",
            [principal.organisationId],
          );
          return { interviews: rows };
        },
      });

      app.get("/v1/org/interviews/reminders", {
        schema: { tags: ["interviews"], summary: "Interviews needing attention" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          const rows = await db.query(
            "SELECT i.id, i.scheduled_at, a.job_title FROM ats.interviews i JOIN ats.applications a ON a.id = i.application_id " +
              "WHERE i.organisation_id = $1 AND i.scheduled_at BETWEEN now() AND now() + interval '48 hours' ORDER BY i.scheduled_at",
            [principal.organisationId],
          );
          return { reminders: rows };
        },
      });

      app.get("/v1/interviews/:id/slots", {
        schema: { tags: ["interviews"], summary: "Available slots for an interview (candidate or employer)" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query<any>("SELECT i.organisation_id, a.candidate_id FROM ats.interviews i JOIN ats.applications a ON a.id = i.application_id WHERE i.id = $1", [(req.params as any).id]);
          const interview = rows[0];
          if (!interview) throw notFound("Interview not found");
          if (interview.organisation_id !== principal.organisationId && interview.candidate_id !== principal.userId) throw forbidden("Not allowed");
          return { slots: await db.query("SELECT id, starts_at, ends_at FROM ats.interview_slots WHERE organisation_id = $1 AND booked_interview_id IS NULL AND starts_at > now() ORDER BY starts_at LIMIT 50", [interview.organisation_id]) };
        },
      });

      app.post("/v1/interviews/:id/book-slot", {
        schema: { tags: ["interviews"], summary: "Book an interview slot (candidate)" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ slotId: z.string().min(2) }), req.body);
          const rows = await db.query<any>("SELECT i.organisation_id, a.candidate_id FROM ats.interviews i JOIN ats.applications a ON a.id = i.application_id WHERE i.id = $1", [(req.params as any).id]);
          const interview = rows[0];
          if (!interview) throw notFound("Interview not found");
          if (interview.candidate_id !== principal.userId) throw forbidden("Only the candidate can book this slot");
          const slots = await db.query<any>("SELECT * FROM ats.interview_slots WHERE id = $1 AND organisation_id = $2 AND booked_interview_id IS NULL", [input.slotId, interview.organisation_id]);
          if (!slots[0]) throw badRequest("Slot no longer available");
          const minutes = Math.max(15, Math.round((new Date(slots[0].ends_at).getTime() - new Date(slots[0].starts_at).getTime()) / 60000));
          await db.transaction(async (tx) => {
            await tx.query("UPDATE ats.interviews SET scheduled_at = $2, duration_minutes = $3 WHERE id = $1", [(req.params as any).id, slots[0].starts_at, minutes]);
            await tx.query("UPDATE ats.interview_slots SET booked_interview_id = $2 WHERE id = $1", [slots[0].id, (req.params as any).id]);
          });
          return { booked: true, scheduledAt: slots[0].starts_at, durationMinutes: minutes };
        },
      });

      app.post("/v1/interviews/:id/feedback", {
        schema: { tags: ["interviews"], summary: "Submit interview feedback" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.interview");
          const input = parse(z.object({ rating: z.number().int().min(1).max(5), strengths: z.string().max(2000).optional(), concerns: z.string().max(2000).optional(), recommendation: z.enum(["strong_yes", "yes", "no", "strong_no"]).optional() }), req.body);
          const rows = await db.query<any>("SELECT id, organisation_id FROM ats.interviews WHERE id = $1", [(req.params as any).id]);
          if (!rows[0]) throw notFound("Interview not found");
          if (rows[0].organisation_id !== principal.organisationId) throw forbidden("Not your organisation");
          await db.query(
            "INSERT INTO ats.interview_feedback (id, interview_id, interviewer_id, rating, strengths, concerns, recommendation) VALUES ($1,$2,$3,$4,$5,$6,$7) " +
              "ON CONFLICT (interview_id, interviewer_id) DO UPDATE SET rating = $4, strengths = $5, concerns = $6, recommendation = $7, submitted_at = now()",
            [newId("ifb"), rows[0].id, principal.userId, input.rating, input.strengths ?? null, input.concerns ?? null, input.recommendation ?? null],
          );
          return { submitted: true };
        },
      });

      app.get("/v1/interviews/:id/feedback", {
        schema: { tags: ["interviews"], summary: "Interview feedback" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          const rows = await db.query<any>("SELECT organisation_id FROM ats.interviews WHERE id = $1", [(req.params as any).id]);
          if (!rows[0] || rows[0].organisation_id !== principal.organisationId) throw forbidden("Not your organisation");
          return { feedback: await db.query("SELECT id, interviewer_id, rating, strengths, concerns, recommendation, submitted_at FROM ats.interview_feedback WHERE interview_id = $1 ORDER BY submitted_at", [(req.params as any).id]) };
        },
      });

      app.post("/v1/org/interviews/slots", {
        schema: { tags: ["interviews"], summary: "Publish availability slots" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.interview");
          const input = parse(z.object({ startsAt: z.string(), endsAt: z.string(), interviewerId: z.string().optional() }), req.body);
          if (new Date(input.endsAt) <= new Date(input.startsAt)) throw badRequest("End must be after start");
          const id = newId("slot");
          await db.query("INSERT INTO ats.interview_slots (id, organisation_id, interviewer_id, starts_at, ends_at) VALUES ($1,$2,$3,$4,$5)",
            [id, principal.organisationId, input.interviewerId ?? principal.userId, input.startsAt, input.endsAt]);
          reply.code(201);
          return { id };
        },
      });

      app.get("/v1/org/interviews/slots", {
        schema: { tags: ["interviews"], summary: "Availability slots" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          return { slots: await db.query("SELECT id, interviewer_id, starts_at, ends_at, booked_interview_id FROM ats.interview_slots WHERE organisation_id = $1 AND starts_at > now() ORDER BY starts_at", [principal.organisationId]) };
        },
      });

      app.delete("/v1/org/interviews/slots/:id", {
        schema: { tags: ["interviews"], summary: "Remove an availability slot" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.interview");
          await db.query("DELETE FROM ats.interview_slots WHERE id = $1 AND organisation_id = $2", [(req.params as any).id, principal.organisationId]);
          return { removed: true };
        },
      });

      app.post("/v1/interviews/:id/reschedule", {
        schema: { tags: ["interviews"], summary: "Reschedule an interview" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.interview");
          const input = parse(z.object({ scheduledAt: z.string(), durationMinutes: z.number().int().min(15).max(480).optional(), mode: z.string().max(40).optional(), location: z.string().max(300).optional() }), req.body);
          const rows = await db.query<any>("SELECT organisation_id FROM ats.interviews WHERE id = $1", [(req.params as any).id]);
          if (!rows[0] || rows[0].organisation_id !== principal.organisationId) throw forbidden("Not your organisation");
          await db.query("UPDATE ats.interviews SET scheduled_at = $2, duration_minutes = COALESCE($3, duration_minutes), mode = COALESCE($4, mode), location = COALESCE($5, location) WHERE id = $1",
            [(req.params as any).id, input.scheduledAt, input.durationMinutes ?? null, input.mode ?? null, input.location ?? null]);
          return { rescheduled: true, scheduledAt: input.scheduledAt };
        },
      });

      app.post("/v1/interviews/:id/panel", {
        schema: { tags: ["interviews"], summary: "Set interview panel" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.interview");
          const input = parse(z.object({ interviewerIds: z.array(z.string().max(80)).max(20) }), req.body);
          const rows = await db.query<any>("SELECT organisation_id, interviewer_ids FROM ats.interviews WHERE id = $1", [(req.params as any).id]);
          if (!rows[0] || rows[0].organisation_id !== principal.organisationId) throw forbidden("Not your organisation");
          await db.query("UPDATE ats.interviews SET interviewer_ids = $2::text[] WHERE id = $1", [(req.params as any).id, input.interviewerIds]);
          return { interviewerIds: input.interviewerIds };
        },
      });

      app.get("/v1/org/interviews/analytics", {
        schema: { tags: ["interviews"], summary: "Interview analytics" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          const rows = await db.query<any>(
            "SELECT count(*)::int AS total, count(*) FILTER (WHERE i.scheduled_at > now())::int AS upcoming, " +
              "count(*) FILTER (WHERE i.status = 'completed')::int AS completed, count(*) FILTER (WHERE i.status = 'cancelled')::int AS cancelled, " +
              "(SELECT count(*)::int FROM ats.interview_feedback f JOIN ats.interviews i2 ON i2.id = f.interview_id WHERE i2.organisation_id = $1) AS feedback, " +
              "(SELECT round(avg(f.rating)::numeric, 2) FROM ats.interview_feedback f JOIN ats.interviews i2 ON i2.id = f.interview_id WHERE i2.organisation_id = $1) AS avg_rating " +
              "FROM ats.interviews i WHERE i.organisation_id = $1",
            [principal.organisationId],
          );
          return rows[0] ?? {};
        },
      });

      app.get("/v1/org/interview-plans", {
        schema: { tags: ["interviews"], summary: "Interview plans" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          return { plans: await db.query("SELECT id, name, stages, created_at FROM ats.interview_plans WHERE organisation_id = $1 ORDER BY created_at DESC", [principal.organisationId]) };
        },
      });

      app.post("/v1/org/interview-plans", {
        schema: { tags: ["interviews"], summary: "Create an interview plan" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.interview");
          const input = parse(z.object({ name: z.string().min(2).max(120), stages: z.array(z.string().max(120)).max(12).default([]) }), req.body);
          const id = newId("plan");
          await db.query("INSERT INTO ats.interview_plans (id, organisation_id, name, stages) VALUES ($1,$2,$3,$4::jsonb)", [id, principal.organisationId, input.name, JSON.stringify(input.stages)]);
          reply.code(201);
          return { id };
        },
      });

      app.delete("/v1/org/interview-plans/:id", {
        schema: { tags: ["interviews"], summary: "Delete an interview plan" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.interview");
          await db.query("DELETE FROM ats.interview_plans WHERE id = $1 AND organisation_id = $2", [(req.params as any).id, principal.organisationId]);
          return { removed: true };
        },
      });

      app.get("/v1/org/reports/activity", {
        schema: { tags: ["reports"], summary: "Hiring activity report" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          const stages = await db.query("SELECT stage, count(*)::int AS n FROM ats.applications WHERE organisation_id = $1 GROUP BY stage ORDER BY n DESC", [principal.organisationId]);
          const recent = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM ats.applications WHERE organisation_id = $1 AND created_at > now() - interval '30 days'", [principal.organisationId]);
          const interviews = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM ats.interviews WHERE organisation_id = $1 AND scheduled_at > now()", [principal.organisationId]);
          return { applications30d: recent[0]?.n ?? 0, upcomingInterviews: interviews[0]?.n ?? 0, stages };
        },
      });

      app.get("/v1/org/question-bank", {
        schema: { tags: ["assessments"], summary: "Question bank" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          return { questions: await db.query("SELECT id, category, prompt, type, options, points, created_at FROM ats.question_bank WHERE organisation_id = $1 ORDER BY created_at DESC", [principal.organisationId]) };
        },
      });

      app.post("/v1/org/question-bank", {
        schema: { tags: ["assessments"], summary: "Add a question to the bank" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.write");
          const input = parse(z.object({ category: z.string().max(60).optional(), prompt: z.string().min(2).max(1000), type: z.enum(["single", "multiple", "boolean"]).default("single"), options: z.array(z.string().max(200)).max(10).default([]), answer: z.union([z.string(), z.array(z.string())]), points: z.number().int().min(1).max(10).default(1) }), req.body);
          const id = newId("qbn");
          await db.query("INSERT INTO ats.question_bank (id, organisation_id, category, prompt, type, options, answer, points) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8)", [id, principal.organisationId, input.category ?? null, input.prompt, input.type, JSON.stringify(input.options), JSON.stringify(input.answer), input.points]);
          reply.code(201);
          return { id };
        },
      });

      app.delete("/v1/org/question-bank/:id", {
        schema: { tags: ["assessments"], summary: "Remove a bank question" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.write");
          await db.query("DELETE FROM ats.question_bank WHERE id = $1 AND organisation_id = $2", [(req.params as any).id, principal.organisationId]);
          return { removed: true };
        },
      });

      app.get("/v1/org/assessment-templates", {
        schema: { tags: ["assessments"], summary: "Assessment templates" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          return { templates: await db.query("SELECT id, title, description, duration_minutes, pass_score, jsonb_array_length(questions) AS question_count, created_at FROM ats.assessment_templates WHERE organisation_id = $1 ORDER BY created_at DESC", [principal.organisationId]) };
        },
      });

      app.post("/v1/org/assessment-templates", {
        schema: { tags: ["assessments"], summary: "Create an assessment template" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.write");
          const input = parse(z.object({
            title: z.string().min(2).max(160), description: z.string().max(2000).optional(),
            durationMinutes: z.number().int().min(5).max(240).default(30), passScore: z.number().int().min(0).max(100).default(60), shuffle: z.boolean().default(false),
            questions: z.array(z.object({ id: z.string().max(40), prompt: z.string().min(2).max(1000), type: z.enum(["single", "multiple", "boolean"]).default("single"), options: z.array(z.string().max(200)).max(10).default([]), answer: z.union([z.string(), z.array(z.string())]), points: z.number().int().min(1).max(10).default(1) })).min(1).max(100),
          }), req.body);
          const id = newId("atm");
          await db.query("INSERT INTO ats.assessment_templates (id, organisation_id, title, description, duration_minutes, pass_score, questions, created_by, shuffle) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9)",
            [id, principal.organisationId, input.title, input.description ?? null, input.durationMinutes, input.passScore, JSON.stringify(input.questions), principal.userId, input.shuffle]);
          reply.code(201);
          return { id };
        },
      });

      app.patch("/v1/org/assessment-templates/:id", {
        schema: { tags: ["assessments"], summary: "Update a template and version it" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.write");
          const input = parse(z.object({ title: z.string().min(2).max(160).optional(), description: z.string().max(2000).optional(), durationMinutes: z.number().int().min(5).max(240).optional(), passScore: z.number().int().min(0).max(100).optional(), shuffle: z.boolean().optional(), questions: z.array(z.any()).min(1).max(100).optional() }), req.body);
          const rows = await db.query<any>("SELECT * FROM ats.assessment_templates WHERE id = $1 AND organisation_id = $2", [(req.params as any).id, principal.organisationId]);
          if (!rows[0]) throw notFound("Template not found");
          await db.transaction(async (tx) => {
            await tx.query("UPDATE ats.assessment_templates SET title = COALESCE($2,title), description = COALESCE($3,description), duration_minutes = COALESCE($4,duration_minutes), pass_score = COALESCE($5,pass_score), shuffle = COALESCE($6,shuffle), questions = COALESCE($7::jsonb,questions), version = version + 1 WHERE id = $1",
              [rows[0].id, input.title ?? null, input.description ?? null, input.durationMinutes ?? null, input.passScore ?? null, input.shuffle ?? null, input.questions ? JSON.stringify(input.questions) : null]);
            const fresh = await tx.query<any>("SELECT * FROM ats.assessment_templates WHERE id = $1", [rows[0].id]);
            if (fresh[0]) await tx.query("INSERT INTO ats.assessment_template_versions (id, template_id, version, snapshot) VALUES ($1,$2,$3,$4::jsonb)", [newId("avs"), rows[0].id, fresh[0].version, JSON.stringify(fresh[0])]);
          });
          return { updated: true };
        },
      });

      app.get("/v1/org/assessment-templates/:id/versions", {
        schema: { tags: ["assessments"], summary: "Template versions" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          return { versions: await db.query("SELECT version, created_at FROM ats.assessment_template_versions v JOIN ats.assessment_templates t ON t.id = v.template_id WHERE v.template_id = $1 AND t.organisation_id = $2 ORDER BY version DESC", [(req.params as any).id, principal.organisationId]) };
        },
      });

      app.get("/v1/org/assessment-attempts", {
        schema: { tags: ["assessments"], summary: "Assessment attempts and results" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          return { attempts: await db.query("SELECT a.id, a.application_id, a.candidate_id, a.status, a.score, a.submitted_at, t.title, (SELECT count(*)::int FROM ats.assessment_integrity_events e WHERE e.attempt_id = a.id) AS integrity_events, (SELECT count(*)::int FROM ats.assessment_appeals ap WHERE ap.attempt_id = a.id) AS appeals FROM ats.assessment_attempts a JOIN ats.assessment_templates t ON t.id = a.template_id WHERE a.organisation_id = $1 ORDER BY a.created_at DESC", [principal.organisationId]) };
        },
      });

      app.post("/v1/org/assessment-attempts", {
        schema: { tags: ["assessments"], summary: "Invite a candidate to an assessment" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.write");
          const input = parse(z.object({ applicationId: z.string(), templateId: z.string() }), req.body);
          const app = await db.query<any>("SELECT id, candidate_id, organisation_id FROM ats.applications WHERE id = $1", [input.applicationId]);
          if (!app[0] || app[0].organisation_id !== principal.organisationId) throw forbidden("Not your application");
          const template = await db.query<any>("SELECT id FROM ats.assessment_templates WHERE id = $1 AND organisation_id = $2", [input.templateId, principal.organisationId]);
          if (!template[0]) throw notFound("Template not found");
          const id = newId("atr");
          await db.transaction(async (tx) => {
            await tx.query("INSERT INTO ats.assessment_attempts (id, template_id, application_id, candidate_id, organisation_id) VALUES ($1,$2,$3,$4,$5)", [id, input.templateId, input.applicationId, app[0].candidate_id, principal.organisationId]);
            await emitEvent(tx, SCHEMA, SCHEMA, { type: "assessment.invited", aggregateType: "assessment_attempt", aggregateId: id, payload: { organisationId: principal.organisationId, attemptId: id, templateId: input.templateId, amount: 500, currency: "NGN" } });
          });
          const billingUrl = optionalEnv("BILLING_URL");
          const internalSecret = optionalEnv("EVENT_SIGNING_SECRET");
          if (billingUrl && internalSecret) {
            await fetch(billingUrl + "/v1/billing/usage-charges", { method: "POST", headers: { "content-type": "application/json", "x-internal-secret": internalSecret }, body: JSON.stringify({ organisationId: principal.organisationId, description: "Assessment invite", amount: 500, currency: "NGN", source: "assessment" }) }).catch(() => undefined);
          }
          const providerUrl = optionalEnv("ASSESSMENT_PROVIDER_URL");
          if (providerUrl) {
            await fetch(providerUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ attemptId: id, templateId: input.templateId, applicationId: input.applicationId, candidateId: app[0].candidate_id }) }).catch(() => undefined);
          }
          reply.code(201);
          return { id, status: "invited" };
        },
      });

      app.get("/v1/org/assessment-analytics", {
        schema: { tags: ["assessments"], summary: "Assessment analytics" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          const rows = await db.query<any>(
            "SELECT count(*)::int AS attempts, count(*) FILTER (WHERE status = 'completed')::int AS completed, " +
              "round(avg(score)::numeric, 1) AS avg_score, count(*) FILTER (WHERE score >= t.pass_score)::int AS passed " +
              "FROM ats.assessment_attempts a JOIN ats.assessment_templates t ON t.id = a.template_id WHERE a.organisation_id = $1",
            [principal.organisationId],
          );
          const row = rows[0] ?? {};
          const completed = Number(row.completed ?? 0);
          return { ...row, passRate: completed > 0 ? Math.round((Number(row.passed ?? 0) / completed) * 100) : 0 };
        },
      });

      app.post("/v1/org/assessment-attempts/:id/feedback", {
        schema: { tags: ["assessments"], summary: "Give feedback on an attempt" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.write");
          const input = parse(z.object({ feedback: z.string().min(2).max(2000) }), req.body);
          await db.query("UPDATE ats.assessment_attempts SET feedback = $3 WHERE id = $1 AND organisation_id = $2", [(req.params as any).id, principal.organisationId, input.feedback]);
          return { updated: true };
        },
      });

      app.post("/v1/org/assessment-attempts/:id/accommodation", {
        schema: { tags: ["assessments"], summary: "Grant extra assessment time" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.write");
          const input = parse(z.object({ extraMinutes: z.number().int().min(0).max(120) }), req.body);
          await db.query("UPDATE ats.assessment_attempts SET extra_time_minutes = $3 WHERE id = $1 AND organisation_id = $2", [(req.params as any).id, principal.organisationId, input.extraMinutes]);
          return { extraMinutes: input.extraMinutes };
        },
      });

      app.post("/v1/assessments/:id/integrity", {
        schema: { tags: ["assessments"], summary: "Record an integrity event" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ type: z.enum(["tab_blur", "copy", "paste", "focus_loss", "multiple_faces", "noise"]) }), req.body);
          const rows = await db.query<any>("SELECT candidate_id FROM ats.assessment_attempts WHERE id = $1", [(req.params as any).id]);
          if (!rows[0] || rows[0].candidate_id !== principal.userId) throw forbidden("Not your assessment");
          await db.query("INSERT INTO ats.assessment_integrity_events (id, attempt_id, type) VALUES ($1,$2,$3)", [newId("iev"), (req.params as any).id, input.type]);
          return { recorded: true };
        },
      });

      app.post("/v1/assessments/:id/appeal", {
        schema: { tags: ["assessments"], summary: "Appeal an assessment result" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ reason: z.string().min(10).max(2000) }), req.body);
          const rows = await db.query<any>("SELECT candidate_id, status FROM ats.assessment_attempts WHERE id = $1", [(req.params as any).id]);
          if (!rows[0] || rows[0].candidate_id !== principal.userId) throw forbidden("Not your assessment");
          if (rows[0].status !== "completed" && rows[0].status !== "expired") throw badRequest("Only completed assessments can be appealed");
          const id = newId("apl");
          await db.query("INSERT INTO ats.assessment_appeals (id, attempt_id, candidate_id, reason) VALUES ($1,$2,$3,$4)", [id, (req.params as any).id, principal.userId, input.reason]);
          reply.code(201);
          return { id, status: "open" };
        },
      });

      app.get("/v1/org/assessment-appeals", {
        schema: { tags: ["assessments"], summary: "Assessment appeals" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.read");
          return { appeals: await db.query("SELECT ap.id, ap.attempt_id, ap.candidate_id, ap.reason, ap.status, ap.resolution, ap.created_at FROM ats.assessment_appeals ap JOIN ats.assessment_attempts a ON a.id = ap.attempt_id WHERE a.organisation_id = $1 ORDER BY ap.created_at DESC", [principal.organisationId]) };
        },
      });

      app.post("/v1/org/assessment-appeals/:id/resolve", {
        schema: { tags: ["assessments"], summary: "Resolve an assessment appeal" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.write");
          const input = parse(z.object({ status: z.enum(["upheld", "rejected"]), resolution: z.string().max(2000).optional() }), req.body);
          await db.query("UPDATE ats.assessment_appeals ap SET status = $2, resolution = $3, resolved_at = now() FROM ats.assessment_attempts a WHERE ap.id = $1 AND a.id = ap.attempt_id AND a.organisation_id = $4", [(req.params as any).id, input.status, input.resolution ?? null, principal.organisationId]);
          return { updated: true };
        },
      });

      app.get("/v1/assessments/me", {
        schema: { tags: ["assessments"], summary: "My assessments" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          return { assessments: await db.query("SELECT a.id, a.status, a.score, a.feedback, a.extra_time_minutes, a.started_at, a.submitted_at, t.title, t.duration_minutes, t.pass_score FROM ats.assessment_attempts a JOIN ats.assessment_templates t ON t.id = a.template_id WHERE a.candidate_id = $1 ORDER BY a.created_at DESC", [principal.userId]) };
        },
      });

      app.post("/v1/assessments/:id/start", {
        schema: { tags: ["assessments"], summary: "Start an assessment" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query<any>("SELECT a.*, t.questions, t.duration_minutes, t.shuffle FROM ats.assessment_attempts a JOIN ats.assessment_templates t ON t.id = a.template_id WHERE a.id = $1", [(req.params as any).id]);
          const attempt = rows[0];
          if (!attempt || attempt.candidate_id !== principal.userId) throw forbidden("Not your assessment");
          if (attempt.status === "completed") throw badRequest("Assessment already submitted");
          await db.query("UPDATE ats.assessment_attempts SET status = 'in_progress', started_at = COALESCE(started_at, now()) WHERE id = $1", [attempt.id]);
          let source = [...(attempt.questions ?? [])];
          if (attempt.shuffle) {
            source = source.sort(() => Math.random() - 0.5).map((question: any) => ({ ...question, options: [...(question.options ?? [])].sort(() => Math.random() - 0.5) }));
          }
          const questions = source.map((question: any) => ({ id: question.id, prompt: question.prompt, type: question.type, options: question.options, points: question.points }));
          return { id: attempt.id, questions, durationMinutes: attempt.duration_minutes, startedAt: attempt.started_at ?? new Date().toISOString() };
        },
      });

      app.post("/v1/assessments/:id/submit", {
        schema: { tags: ["assessments"], summary: "Submit assessment answers" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ answers: z.record(z.union([z.string(), z.array(z.string())])) }), req.body);
          const rows = await db.query<any>("SELECT a.*, t.questions, t.pass_score, t.duration_minutes FROM ats.assessment_attempts a JOIN ats.assessment_templates t ON t.id = a.template_id WHERE a.id = $1", [(req.params as any).id]);
          const attempt = rows[0];
          if (!attempt || attempt.candidate_id !== principal.userId) throw forbidden("Not your assessment");
          if (attempt.status === "completed") throw badRequest("Assessment already submitted");
          if (attempt.started_at) {
            const elapsedMinutes = (Date.now() - new Date(attempt.started_at).getTime()) / 60000;
            if (elapsedMinutes > Number(attempt.duration_minutes ?? 30) + Number(attempt.extra_time_minutes ?? 0) + 1) {
              await db.query("UPDATE ats.assessment_attempts SET status = 'expired', submitted_at = now() WHERE id = $1", [attempt.id]);
              throw badRequest("Time expired for this assessment");
            }
          }
          const questions = attempt.questions ?? [];
          let earned = 0;
          let total = 0;
          for (const question of questions) {
            total += Number(question.points ?? 1);
            const given = input.answers[question.id];
            const expected = question.answer;
            const correct = Array.isArray(expected) ? Array.isArray(given) && expected.length === given.length && expected.every((value: string) => given.includes(value)) : String(given) === String(expected);
            if (correct) earned += Number(question.points ?? 1);
          }
          const score = total > 0 ? Math.round((earned / total) * 100) : 0;
          await db.query("UPDATE ats.assessment_attempts SET status = 'completed', score = $2, answers = $3::jsonb, submitted_at = now() WHERE id = $1", [attempt.id, score, JSON.stringify(input.answers)]);
          return { score, passed: score >= Number(attempt.pass_score ?? 60) };
        },
      });

      app.post("/v1/internal/university-outcomes", {
        schema: { tags: ["ats"], summary: "Aggregate member outcomes for a university", security: [] },
        handler: async (req) => {
          const secret = optionalEnv("EVENT_SIGNING_SECRET");
          if (!secret || req.headers["x-internal-secret"] !== secret) throw forbidden("Internal only");
          const input = parse(z.object({ userIds: z.array(z.string().min(2)).max(500).default([]) }), req.body);
          if (input.userIds.length === 0) return { outcomes: [], total: 0 };
          const rows = await db.query<any>(
            "SELECT candidate_id AS user_id, status, count(*)::int AS count FROM ats.applications WHERE candidate_id = ANY($1::text[]) GROUP BY candidate_id, status",
            [input.userIds],
          );
          return { outcomes: rows, total: rows.reduce((sum, row) => sum + row.count, 0) };
        },
      });

      app.post("/v1/interviews", {
        schema: { tags: ["ats"], summary: "Schedule an interview" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.interview");
          const input = parse(InterviewInput, req.body);
          const rows = await db.query<any>("SELECT * FROM ats.applications WHERE id = $1", [input.applicationId]);
          const application = rows[0];
          if (!application) throw notFound("Application not found");
          if (application.organisation_id !== principal.organisationId) throw forbidden("Not your organisation's application");
          const id = newId("int");
          await db.transaction(async (tx) => {
            await tx.query(
              "INSERT INTO ats.interviews (id, application_id, organisation_id, scheduled_at, duration_minutes, mode, location, provider, interviewer_ids, notes, meeting_url) " +
                "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::text[],$10,$11)",
              [id, input.applicationId, application.organisation_id, input.scheduledAt, input.durationMinutes,
               input.mode, input.location ?? null, input.provider ?? "dexxa_meet", input.interviewerIds, input.notes ?? null, (input.provider ?? "dexxa_meet") === "dexxa_meet" ? "https://meet.dexxabyte.com/" + id : null],
            );
            await tx.query(
              "UPDATE ats.applications SET status = 'interview', stage = 'interview', updated_at = now(), status_changed_at = now() WHERE id = $1",
              [input.applicationId],
            );
            await emitEvent(tx, SCHEMA, SCHEMA, {
              type: "interview.scheduled", aggregateType: "interview", aggregateId: id, traceId: req.id,
              payload: {
                interviewId: id, applicationId: input.applicationId, jobTitle: application.job_title,
                candidateId: application.candidate_id, scheduledAt: input.scheduledAt,
                mode: input.mode, provider: input.provider ?? "dexxa_meet",
              },
            });
          });
          reply.code(201);
          return { interviewId: id };
        },
      });

      app.patch("/v1/interviews/:id", {
        schema: { tags: ["ats"], summary: "Update interview outcome or scorecard" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.interview");
          const { id } = req.params as { id: string };
          const input = parse(z.object({
            status: z.enum(["scheduled", "completed", "cancelled", "no_show"]).optional(),
            scorecard: z.record(z.union([z.string(), z.number(), z.boolean()])).optional(),
            notes: z.string().max(4000).optional(),
          }), req.body);
          const rows = await db.query<any>("SELECT organisation_id FROM ats.interviews WHERE id = $1", [id]);
          if (!rows[0]) throw notFound("Interview not found");
          if (rows[0].organisation_id !== principal.organisationId) throw forbidden("Not permitted");
          await db.query(
            "UPDATE ats.interviews SET status = COALESCE($2, status), scorecard = COALESCE($3::jsonb, scorecard), notes = COALESCE($4, notes) WHERE id = $1",
            [id, input.status ?? null, input.scorecard ? JSON.stringify(input.scorecard) : null, input.notes ?? null],
          );
          return { ok: true };
        },
      });

      app.get("/v1/org/offers", {
        schema: { tags: ["offers"], summary: "Organisation offers" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.offer");
          const rows = await db.query(
            "SELECT o.id, o.application_id, o.salary, o.currency, o.period, o.bonus, o.equity, o.status, o.approval_status, o.expires_at, o.created_at, a.job_title, a.candidate_id FROM ats.offers o JOIN ats.applications a ON a.id = o.application_id WHERE o.organisation_id = $1 ORDER BY o.created_at DESC",
            [principal.organisationId],
          );
          return { offers: rows };
        },
      });

      app.post("/v1/offers/:id/approve", {
        schema: { tags: ["offers"], summary: "Approve or reject an offer" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.offer");
          const input = parse(z.object({ approved: z.boolean(), notes: z.string().max(1000).optional() }), req.body);
          const rows = await db.query<any>("SELECT organisation_id FROM ats.offers WHERE id = $1", [(req.params as any).id]);
          if (!rows[0] || rows[0].organisation_id !== principal.organisationId) throw forbidden("Not your organisation");
          await db.query("UPDATE ats.offers SET approval_status = $2, approved_by = $3, approved_at = now() WHERE id = $1", [(req.params as any).id, input.approved ? "approved" : "rejected", principal.userId]);
          return { approvalStatus: input.approved ? "approved" : "rejected" };
        },
      });

      app.post("/v1/offers/:id/negotiate", {
        schema: { tags: ["offers"], summary: "Counter an offer" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ salary: z.number().int().positive().optional(), bonus: z.number().nonnegative().optional(), note: z.string().max(1000).optional() }), req.body);
          const rows = await db.query<any>("SELECT o.organisation_id, a.candidate_id, o.negotiation FROM ats.offers o JOIN ats.applications a ON a.id = o.application_id WHERE o.id = $1", [(req.params as any).id]);
          if (!rows[0]) throw notFound("Offer not found");
          if (rows[0].candidate_id !== principal.userId) throw forbidden("Only the candidate can counter");
          const entry = { salary: input.salary ?? null, bonus: input.bonus ?? null, note: input.note ?? null, at: new Date().toISOString() };
          const history = [...(rows[0].negotiation ?? []), entry];
          await db.query("UPDATE ats.offers SET negotiation = $2::jsonb, status = 'negotiating' WHERE id = $1", [(req.params as any).id, JSON.stringify(history)]);
          return { negotiation: history };
        },
      });

      app.get("/v1/offers/expiring", {
        schema: { tags: ["offers"], summary: "Offers expiring soon" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.offer");
          return { offers: await db.query("SELECT id, application_id, salary, currency, expires_at, status FROM ats.offers WHERE organisation_id = $1 AND status IN ('sent','draft') AND expires_at BETWEEN now() AND now() + interval '7 days' ORDER BY expires_at", [principal.organisationId]) };
        },
      });

      app.get("/v1/offers/:id/contract.pdf", {
        schema: { tags: ["offers"], summary: "Offer contract PDF" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const rows = await db.query<any>("SELECT o.*, a.job_title, a.candidate_id FROM ats.offers o JOIN ats.applications a ON a.id = o.application_id WHERE o.id = $1", [(req.params as any).id]);
          const offer = rows[0];
          if (!offer) throw notFound("Offer not found");
          if (offer.organisation_id !== principal.organisationId && offer.candidate_id !== principal.userId) throw forbidden("Not allowed");
          const allowances = Array.isArray(offer.allowances) ? offer.allowances.map((item: any) => typeof item === "string" ? item : item.label ?? "").filter(Boolean).join(", ") : "";
          const lines: CvLine[] = [
            { text: "Offer of Employment", size: 22, bold: true },
            { text: offer.job_title ?? "Role", size: 14, bold: true, gap: 8, rule: true },
            { text: "Base salary: " + (offer.salary ?? "—") + " " + (offer.currency ?? "") + " / " + (offer.period ?? "year"), size: 11, gap: 6 },
            { text: offer.bonus ? "Bonus: " + offer.bonus : "", size: 11, gap: 2 },
            { text: offer.equity ? "Equity: " + offer.equity : "", size: 11, gap: 2 },
            { text: allowances ? "Allowances: " + allowances : "", size: 11, gap: 2 },
            { text: offer.start_date ? "Start date: " + new Date(offer.start_date).toLocaleDateString("en-GB") : "", size: 11, gap: 2 },
            { text: offer.expires_at ? "Accept by: " + new Date(offer.expires_at).toLocaleDateString("en-GB") : "", size: 11, gap: 10 },
            { text: offer.notes ?? "", size: 10, gap: 10 },
            { text: "Status: " + offer.status + " · approval: " + offer.approval_status, size: 10, gap: 6 },
            { text: "Generated by Dexxa Jobs OS", size: 9, gap: 12 },
          ];
          reply.header("content-type", "application/pdf").header("content-disposition", 'attachment; filename="offer.pdf"');
          return reply.send(buildCvPdf(lines));
        },
      });

      app.post("/v1/offers/:id/withdraw", {
        schema: { tags: ["offers"], summary: "Withdraw an offer" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.offer");
          const rows = await db.query<any>("SELECT organisation_id, status, version FROM ats.offers WHERE id = $1", [(req.params as any).id]);
          if (!rows[0] || rows[0].organisation_id !== principal.organisationId) throw forbidden("Not your organisation");
          if (["accepted", "signed", "withdrawn"].includes(rows[0].status)) throw badRequest("Offer cannot be withdrawn");
          await db.transaction(async (tx) => {
            await tx.query("UPDATE ats.offers SET status = 'withdrawn', version = version + 1 WHERE id = $1", [(req.params as any).id]);
            const snapshot = await tx.query<any>("SELECT * FROM ats.offers WHERE id = $1", [(req.params as any).id]);
            if (snapshot[0]) await tx.query("INSERT INTO ats.offer_versions (id, offer_id, version, snapshot, created_by) VALUES ($1,$2,$3,$4::jsonb,$5)",
              [newId("ofv"), snapshot[0].id, snapshot[0].version, JSON.stringify(snapshot[0]), principal.userId]);
          });
          return { status: "withdrawn" };
        },
      });

      app.get("/v1/offers/:id/versions", {
        schema: { tags: ["offers"], summary: "Offer version history" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query<any>("SELECT organisation_id FROM ats.offers WHERE id = $1", [(req.params as any).id]);
          if (!rows[0] || rows[0].organisation_id !== principal.organisationId) throw forbidden("Not your organisation");
          return { versions: await db.query("SELECT version, snapshot, created_at FROM ats.offer_versions WHERE offer_id = $1 ORDER BY version DESC", [(req.params as any).id]) };
        },
      });

      app.get("/v1/org/offers/:id/checks", {
        schema: { tags: ["offers"], summary: "Pre-employment checks" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.offer");
          return { checks: await db.query("SELECT id, kind, status, result, created_at, updated_at FROM ats.pre_employment_checks WHERE offer_id = $1 AND organisation_id = $2 ORDER BY created_at", [(req.params as any).id, principal.organisationId]) };
        },
      });

      app.post("/v1/org/offers/:id/checks", {
        schema: { tags: ["offers"], summary: "Request a pre-employment check" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.offer");
          const input = parse(z.object({ kind: z.enum(["background", "reference", "qualification", "right_to_work"]) }), req.body);
          const offers = await db.query<any>("SELECT id FROM ats.offers WHERE id = $1 AND organisation_id = $2", [(req.params as any).id, principal.organisationId]);
          if (!offers[0]) throw notFound("Offer not found");
          const id = newId("chk");
          await db.query("INSERT INTO ats.pre_employment_checks (id, offer_id, organisation_id, kind) VALUES ($1,$2,$3,$4)", [id, offers[0].id, principal.organisationId, input.kind]);
          reply.code(201);
          return { id, status: "pending" };
        },
      });

      app.patch("/v1/org/offers/:id/checks/:checkId", {
        schema: { tags: ["offers"], summary: "Update a pre-employment check" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.offer");
          const input = parse(z.object({ status: z.enum(["pending", "passed", "failed", "cancelled"]), result: z.string().max(1000).optional() }), req.body);
          await db.query("UPDATE ats.pre_employment_checks SET status = $3, result = $4, updated_at = now() WHERE id = $1 AND organisation_id = $2", [(req.params as any).checkId, principal.organisationId, input.status, input.result ?? null]);
          return { updated: true };
        },
      });

      app.post("/v1/offers", {
        schema: { tags: ["ats"], summary: "Create an offer" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "ats.offer");
          const input = parse(OfferInput, req.body);
          const rows = await db.query<any>("SELECT * FROM ats.applications WHERE id = $1", [input.applicationId]);
          const application = rows[0];
          if (!application) throw notFound("Application not found");
          if (application.organisation_id !== principal.organisationId) throw forbidden("Not permitted");
          const id = newId("off");
          await db.transaction(async (tx) => {
            await tx.query(
              "INSERT INTO ats.offers (id, application_id, organisation_id, salary, currency, period, start_date, status, notes, expires_at) " +
                "VALUES ($1,$2,$3,$4,$5,$6,$7::date,'sent',$8,$9)",
              [id, input.applicationId, application.organisation_id, input.salary ?? null,
               input.currency ?? null, input.period, input.startDate ?? null, input.notes ?? null, input.expiresAt ?? null],
            );
            await tx.query("UPDATE ats.applications SET status = 'offer', stage = 'offer', updated_at = now(), status_changed_at = now() WHERE id = $1", [input.applicationId]);
            await emitEvent(tx, SCHEMA, SCHEMA, {
              type: "offer.created", aggregateType: "offer", aggregateId: id, traceId: req.id,
              payload: {
                offerId: id, applicationId: input.applicationId, jobTitle: application.job_title,
                candidateId: application.candidate_id, salary: input.salary ?? null, currency: input.currency ?? null,
              },
            });
          });
          reply.code(201);
          return { offerId: id };
        },
      });

      app.patch("/v1/offers/:id", {
        schema: { tags: ["ats"], summary: "Accept or decline an offer" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const { id } = req.params as { id: string };
          const input = parse(OfferDecision, req.body);
          const rows = await db.query<any>(
            "SELECT o.*, a.candidate_id, a.organisation_id, a.id AS app_id FROM ats.offers o " +
              "JOIN ats.applications a ON a.id = o.application_id WHERE o.id = $1", [id],
          );
          const offer = rows[0];
          if (!offer) throw notFound("Offer not found");
          if (offer.candidate_id !== principal.userId) throw forbidden("Only the candidate can respond to an offer");
          await db.transaction(async (tx) => {
            await tx.query(
              "UPDATE ats.offers SET status = $2, responded_at = now() WHERE id = $1",
              [id, input.decision === "accepted" ? "accepted" : "declined"],
            );
            await tx.query(
              "UPDATE ats.applications SET status = $2, stage = $2, updated_at = now(), status_changed_at = now() WHERE id = $1",
              [offer.app_id, input.decision === "accepted" ? "hired" : "rejected"],
            );
            if (input.decision === "accepted") {
              const existingTasks = await tx.query<{ n: number }>("SELECT count(*)::int AS n FROM ats.onboarding_tasks WHERE application_id = $1", [offer.app_id]);
              if ((existingTasks[0]?.n ?? 0) === 0) {
                for (const title of ["Sign employment contract", "Submit identity and qualification documents", "Complete onboarding profile"]) {
                  await tx.query("INSERT INTO ats.onboarding_tasks (id, application_id, organisation_id, title, due_at) VALUES ($1,$2,$3,$4, now() + interval '7 days')", [newId("onb"), offer.app_id, offer.organisation_id, title]);
                }
              }
              await emitEvent(tx, SCHEMA, SCHEMA, {
                type: "offer.accepted", aggregateType: "offer", aggregateId: id, traceId: req.id,
                payload: {
                  offerId: id, applicationId: offer.app_id, candidateId: offer.candidate_id,
                  organisationId: offer.organisation_id,
                  salary: offer.salary, currency: offer.currency,
                },
              });
              await emitEvent(tx, SCHEMA, SCHEMA, {
                type: "employee.onboarding.requested", aggregateType: "application", aggregateId: offer.app_id,
                payload: { applicationId: offer.app_id, candidateId: offer.candidate_id, organisationId: offer.organisation_id },
              });
            }
          });
          await audit(db, SCHEMA, {
            actorId: principal.userId, action: "offer." + input.decision, resourceType: "offer", resourceId: id, requestId: req.id,
          });
          return { status: input.decision };
        },
      });

      app.get("/v1/org/recruitment/metrics", {
        schema: { tags: ["ats"], summary: "Recruitment intelligence for the organisation" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "analytics.read");
          if (!principal.organisationId) return { metrics: {} };
          const rows = await db.query<any>(
            "SELECT count(*)::int AS total, " +
              "count(*) FILTER (WHERE status = 'hired')::int AS hires, " +
              "count(*) FILTER (WHERE status = 'rejected')::int AS rejections, " +
              "count(*) FILTER (WHERE status = 'interview')::int AS interviews, " +
              "round(avg(EXTRACT(EPOCH FROM (status_changed_at - created_at)) / 3600)::numeric, 1) AS avg_hours_to_decision " +
              "FROM ats.applications WHERE organisation_id = $1", [principal.organisationId],
          );
          return { metrics: rows[0] ?? {} };
        },
      });
    },
  });
  const funnelRefresh = setInterval(async () => {
    if (!backgroundWorkersEnabled()) return;
    try { await db.query("REFRESH MATERIALIZED VIEW CONCURRENTLY ats.application_funnel_mv"); }
    catch { try { await db.query("REFRESH MATERIALIZED VIEW ats.application_funnel_mv"); } catch (err) { log.warn({ err }, "funnel refresh failed"); } }
  }, 5 * 60_000);
  funnelRefresh.unref();

  const reminderTimer = setInterval(async () => {
    if (!backgroundWorkersEnabled()) return;
    try {
      const due = await db.query<any>(
        "SELECT r.*, a.job_title FROM ats.application_reminders r JOIN ats.applications a ON a.id = r.application_id " +
          "WHERE r.sent_at IS NULL AND r.due_at <= now() LIMIT 25",
      );
      for (const reminder of due) {
        await db.transaction(async (tx) => {
          await tx.query("UPDATE ats.application_reminders SET sent_at = now() WHERE id = $1", [reminder.id]);
          await emitEvent(tx, SCHEMA, SCHEMA, {
            type: "application.reminder.due", aggregateType: "application", aggregateId: reminder.application_id,
            payload: { candidateId: reminder.candidate_id, applicationId: reminder.application_id, jobTitle: reminder.job_title, kind: reminder.kind },
          });
        });
      }
    } catch (err) { log.error({ err }, "reminder sweep failed"); }
  }, 60_000);
  reminderTimer.unref();

  service.app.log.info("ats ready");
}

main().catch((err) => { log.error({ err }, "ats failed to start"); process.exit(1); });
