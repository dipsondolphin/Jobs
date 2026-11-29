import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";
import {
  audit, authHelpers, clientIp, conflict, createDatabase, createService, createTokenVerifier,
  emitEvent, envInt, forbidden, loadDotEnv, newId, notFound, optionalEnv, parse, registerInbox,
  requirePermission, runMigrations, sharedTablesSQL, startOutboxPublisher, createLogger, badRequest, unprocessable,
} from "@dexxa/kernel";
import { CreateApplicationInput } from "@dexxa/contracts";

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
                "resume_document_id, answers, status, stage) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,'submitted','applied')",
              [id, input.jobId, job.title, job.organisationId, null, principal.userId,
               input.coverLetter ?? null, input.resumeDocumentId ?? null, JSON.stringify(input.answers)],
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
            "SELECT id, job_id, job_title, candidate_id, status, stage, rating, created_at, updated_at " +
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
              "INSERT INTO ats.interviews (id, application_id, organisation_id, scheduled_at, duration_minutes, mode, location, provider, interviewer_ids, notes) " +
                "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::text[],$10)",
              [id, input.applicationId, application.organisation_id, input.scheduledAt, input.durationMinutes,
               input.mode, input.location ?? null, input.provider ?? "dexxa_meet", input.interviewerIds, input.notes ?? null],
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
  service.app.log.info("ats ready");
}

main().catch((err) => { log.error({ err }, "ats failed to start"); process.exit(1); });
