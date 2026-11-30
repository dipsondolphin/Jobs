import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";
import {
  authHelpers, createDatabase, createService, createTokenVerifier, emitEvent, envInt,
  loadDotEnv, newId, notFound, optionalEnv, parse, registerInbox, requirePermission,
  runMigrations, sharedTablesSQL, shortCode, slugify, startOutboxPublisher, createLogger, forbidden,
} from "@dexxa/kernel";

loadDotEnv();
const log = createLogger("universities");
const PORT = envInt("UNIVERSITIES_PORT", 4007);
const SCHEMA = "universities";
const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "migrations");

const SEED = [
  ["University of Lagos", "NG", "Lagos", "public", 1962],
  ["University of Ibadan", "NG", "Oyo", "public", 1948],
  ["Obafemi Awolowo University", "NG", "Osun", "public", 1961],
  ["Ahmadu Bello University", "NG", "Kaduna", "public", 1962],
  ["University of Nigeria, Nsukka", "NG", "Enugu", "public", 1955],
  ["Covenant University", "NG", "Ogun", "private", 2002],
  ["Federal University of Technology, Akure", "NG", "Ondo", "public", 1981],
  ["Lagos State University", "NG", "Lagos", "public", 1983],
  ["University of Cape Town", "ZA", "Western Cape", "public", 1829],
  ["University of Nairobi", "KE", "Nairobi", "public", 1970],
  ["University of Ghana", "GH", "Greater Accra", "public", 1948],
  ["University of Oxford", "GB", "Oxfordshire", "public", 1096],
] as const;

async function main() {
  const db = await createDatabase({ service: SCHEMA, dataDir: path.resolve("var/data/universities") });
  await runMigrations(db, migrationsDir, SCHEMA);
  await db.exec(sharedTablesSQL(SCHEMA));

  const count = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM universities.institutions");
  if ((count[0]?.n ?? 0) === 0) {
    for (const [name, country, region, type, founded] of SEED) {
      const id = newId("uni");
      await db.query(
        "INSERT INTO universities.institutions (id, name, slug, country, region, type, founded_year, source, source_url, description) " +
          "VALUES ($1,$2,$3,$4,$5,$6,$7,'manual_seed','https://www.wikidata.org/',$8) ON CONFLICT DO NOTHING",
        [id, name, slugify(name) + "-" + shortCode(3).toLowerCase(), country, region, type, founded,
         name + " is listed from public reference data. Accreditation and programme information has not yet been verified by the institution."],
      );
    }
    log.info({ seeded: SEED.length }, "institution reference data seeded");
  }

  const issuer = optionalEnv("JWT_ISSUER") ?? "http://127.0.0.1:4001";
  const identityUrl = optionalEnv("IDENTITY_URL") ?? "http://127.0.0.1:4001";
  const internalSecret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
  const busUrl = optionalEnv("BUS_URL") ?? "http://127.0.0.1:4011";
  const verifier = createTokenVerifier({ issuer, jwksUrl: identityUrl + "/.well-known/jwks.json" });
  const publisher = startOutboxPublisher({ db, schema: SCHEMA, service: SCHEMA, busUrl, secret: internalSecret });

  const service = await createService({
    name: "universities",
    version: "1.0.0",
    port: PORT,
    description: "Global institution directory, programmes, graduation cohorts and employability analytics.",
    checks: [{ name: "database", check: () => db.ping() }],
    onShutdown: async () => { publisher.stop(); await db.close(); },
    register: async (app) => {
      const helpers = authHelpers(verifier);

      registerInbox(app, {
        db, schema: SCHEMA, secret: internalSecret, service: SCHEMA,
        handlers: {
          "offer.accepted": async (evt) => {
            await db.query(
              "INSERT INTO universities.outbox_events (id, type, producer, aggregate_type, aggregate_id, payload) " +
                "VALUES ($1,'university.graduate_employed','universities','candidate',$2,$3::jsonb) ON CONFLICT DO NOTHING",
              [newId("evt"), evt.payload.candidateId, JSON.stringify({ candidateId: evt.payload.candidateId })],
            );
          },
        },
      });

      app.get("/v1/universities", {
        schema: { tags: ["universities"], summary: "Search the institution directory", security: [] },
        handler: async (req) => {
          const q = req.query as { q?: string; country?: string; type?: string; limit?: string };
          const limit = Math.min(Number(q.limit) || 20, 100);
          const rows = await db.query(
            "SELECT id, name, slug, country, region, city, type, logo_url, verification_status, founded_year, " +
              "(SELECT count(*)::int FROM universities.programmes p WHERE p.institution_id = i.id) AS programme_count " +
              "FROM universities.institutions i WHERE ($1::text IS NULL OR name ILIKE '%' || $1 || '%' OR $1 = ANY(aliases)) " +
              "AND ($2::text IS NULL OR country = $2) AND ($3::text IS NULL OR type = $3) " +
              "ORDER BY verification_status = 'verified' DESC, name ASC LIMIT $4",
            [q.q ?? null, q.country ?? null, q.type ?? null, limit],
          );
          return { institutions: rows };
        },
      });

      app.get("/v1/universities/:slug", {
        schema: { tags: ["universities"], summary: "Institution profile", security: [] },
        handler: async (req) => {
          const { slug } = req.params as { slug: string };
          const rows = await db.query<any>("SELECT * FROM universities.institutions WHERE slug = $1 OR id = $1", [slug]);
          const institution = rows[0];
          if (!institution) throw notFound("Institution not found");
          const programmes = await db.query(
            "SELECT id, name, level, field, duration_years FROM universities.programmes WHERE institution_id = $1 ORDER BY level, name",
            [institution.id],
          );
          return { institution, programmes, sourceNote: "Directory data is reference material until claimed and verified by the institution." };
        },
      });

      app.post("/v1/universities/:id/logo", {
        schema: { tags: ["universities"], summary: "Set an institution logo" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "universities.write");
          const input = parse(z.object({ logoUrl: z.string().max(600) }), req.body);
          const rows = await db.query<any>("UPDATE universities.institutions SET logo_url = $2, updated_at = now() WHERE id = $1 RETURNING id, slug, logo_url", [(req.params as any).id, input.logoUrl || null]);
          if (!rows[0]) throw notFound("Institution not found");
          reply.code(200);
          return { updated: true, logoUrl: rows[0].logo_url };
        },
      });

      app.post("/v1/universities/:id/claim", {
        schema: { tags: ["universities"], summary: "Claim an institution profile" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "universities.write");
          const { id } = req.params as { id: string };
          await db.query(
            "UPDATE universities.institutions SET verification_status = 'pending', claimed_by = $2 WHERE id = $1", [id, principal.userId],
          );
          return { status: "pending" };
        },
      });

      app.post("/v1/universities/:id/programmes", {
        schema: { tags: ["universities"], summary: "Add an academic programme" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "universities.write");
          const { id } = req.params as { id: string };
          const input = parse(z.object({
            name: z.string().min(2).max(200),
            level: z.enum(["undergraduate", "postgraduate", "diploma", "doctorate"]).default("undergraduate"),
            field: z.string().max(120).optional(),
            durationYears: z.number().int().min(1).max(10).optional(),
          }), req.body);
          const programmeId = newId("prog");
          await db.query(
            "INSERT INTO universities.programmes (id, institution_id, name, level, field, duration_years) VALUES ($1,$2,$3,$4,$5,$6)",
            [programmeId, id, input.name, input.level, input.field ?? null, input.durationYears ?? null],
          );
          reply.code(201);
          return { id: programmeId };
        },
      });

      app.post("/v1/cohorts", {
        schema: { tags: ["cohorts"], summary: "Create a graduating cohort" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "universities.write");
          const input = parse(z.object({
            institutionId: z.string().min(3),
            name: z.string().min(2).max(120),
            graduationYear: z.number().int().min(2000).max(2100),
          }), req.body);
          const id = newId("coh");
          const inviteCode = shortCode(8);
          await db.query(
            "INSERT INTO universities.cohorts (id, institution_id, name, graduation_year, invite_code, created_by) VALUES ($1,$2,$3,$4,$5,$6)",
            [id, input.institutionId, input.name, input.graduationYear, inviteCode, principal.userId],
          );
          reply.code(201);
          return { cohortId: id, inviteCode };
        },
      });

      app.post("/v1/cohorts/join", {
        schema: { tags: ["cohorts"], summary: "Join a cohort with an invite code" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const { inviteCode } = parse(z.object({ inviteCode: z.string().min(4).max(20) }), req.body);
          const rows = await db.query<any>("SELECT id, institution_id FROM universities.cohorts WHERE upper(invite_code) = upper($1)", [inviteCode]);
          const cohort = rows[0];
          if (!cohort) throw notFound("Invalid invitation code");
          await db.query("INSERT INTO universities.cohort_members (cohort_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [cohort.id, principal.userId]);
          await db.transaction(async (tx) => {
            await emitEvent(tx, SCHEMA, SCHEMA, {
              type: "university.student.registered", aggregateType: "cohort", aggregateId: cohort.id,
              payload: { cohortId: cohort.id, userId: principal.userId, institutionId: cohort.institution_id },
            });
          });
          return { cohortId: cohort.id };
        },
      });

      app.get("/v1/cohorts/me", {
        schema: { tags: ["cohorts"], summary: "My cohorts" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query(
            "SELECT c.id, c.name, c.graduation_year, c.invite_code, i.name AS institution_name, " +
              "(SELECT count(*)::int FROM universities.cohort_members m WHERE m.cohort_id = c.id) AS members " +
              "FROM universities.cohorts c JOIN universities.institutions i ON i.id = c.institution_id " +
              "JOIN universities.cohort_members cm ON cm.cohort_id = c.id WHERE cm.user_id = $1",
            [principal.userId],
          );
          return { cohorts: rows };
        },
      });

      app.get("/v1/universities/:id/funnel", {
        schema: { tags: ["universities"], summary: "Programme-to-placement funnel" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "universities.read");
          const { id } = req.params as { id: string };
          const institutions = await db.query<any>("SELECT id, name, slug FROM universities.institutions WHERE id = $1 OR slug = $1", [id]);
          const institution = institutions[0];
          if (!institution) throw notFound("Institution not found");
          const programmes = await db.query<any>("SELECT count(*)::int AS count FROM universities.programmes WHERE institution_id = $1", [institution.id]);
          const cohorts = await db.query<any>(
            "SELECT c.id, c.name, c.graduation_year, c.invite_code, (SELECT count(*)::int FROM universities.cohort_members m WHERE m.cohort_id = c.id) AS members FROM universities.cohorts c WHERE c.institution_id = $1 ORDER BY c.graduation_year DESC, c.name",
            [institution.id],
          );
          const memberRows = await db.query<any>(
            "SELECT DISTINCT m.user_id, m.cohort_id FROM universities.cohort_members m JOIN universities.cohorts c ON c.id = m.cohort_id WHERE c.institution_id = $1",
            [institution.id],
          );
          const userIds = [...new Set(memberRows.map((row) => row.user_id))];
          let outcomes: any[] = [];
          if (userIds.length > 0) {
            const atsUrl = optionalEnv("ATS_URL") ?? "http://127.0.0.1:4006";
            const secret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
            const response = await fetch(atsUrl + "/v1/internal/university-outcomes", { method: "POST", headers: { "content-type": "application/json", "x-internal-secret": secret }, body: JSON.stringify({ userIds }) }).catch(() => null);
            const data = await response?.json().catch(() => null);
            outcomes = data?.outcomes ?? [];
          }
          const statusByUser = new Map<string, Record<string, number>>();
          for (const row of outcomes) {
            if (!statusByUser.has(row.user_id)) statusByUser.set(row.user_id, {});
            statusByUser.get(row.user_id)![row.status === "applied" ? "submitted" : row.status] = row.count;
          }
          const counts: Record<string, number> = { students: userIds.length, submitted: 0, screening: 0, shortlisted: 0, interview: 0, offer: 0, hired: 0 };
          for (const perUser of statusByUser.values()) for (const [stage, value] of Object.entries(perUser)) if (stage in counts) counts[stage] += Number(value);
          const reachedShortlist = counts.shortlisted + counts.interview + counts.offer + counts.hired;
          const reachedInterview = counts.interview + counts.offer + counts.hired;
          const reachedOffer = counts.offer + counts.hired;
          const rate = (to: number, from: number) => (from ? Math.round((to / from) * 1000) / 10 : 0);
          const conversion = {
            studentsToApplied: rate(counts.submitted + reachedShortlist, counts.students),
            appliedToShortlist: rate(reachedShortlist, counts.submitted + reachedShortlist),
            shortlistToInterview: rate(reachedInterview, reachedShortlist),
            interviewToOffer: rate(reachedOffer, reachedInterview),
            offerToHire: rate(counts.hired, reachedOffer),
            placementRate: rate(counts.hired, counts.students),
          };
          const stages = [
            { stage: "programmes", label: "Programmes", count: programmes[0]?.count ?? 0 },
            { stage: "cohorts", label: "Cohorts", count: cohorts.length },
            { stage: "students", label: "Students", count: counts.students },
            { stage: "applied", label: "Applied", count: counts.submitted + reachedShortlist },
            { stage: "shortlisted", label: "Shortlisted", count: reachedShortlist },
            { stage: "interview", label: "Interview", count: reachedInterview },
            { stage: "hired", label: "Placed", count: counts.hired },
          ];
          const cohortRows = cohorts.map((cohort) => {
            const members = memberRows.filter((member) => member.cohort_id === cohort.id);
            let applied = 0, shortlisted = 0, placed = 0;
            for (const member of members) {
              const perUser = statusByUser.get(member.user_id) ?? {};
              applied += (perUser.submitted ?? 0) + (perUser.shortlisted ?? 0) + (perUser.interview ?? 0) + (perUser.offer ?? 0) + (perUser.hired ?? 0);
              shortlisted += (perUser.shortlisted ?? 0) + (perUser.interview ?? 0) + (perUser.offer ?? 0) + (perUser.hired ?? 0);
              placed += perUser.hired ?? 0;
            }
            return { ...cohort, applied, shortlisted, placed };
          });
          return { institution, counts, conversion, stages, cohorts: cohortRows };
        },
      });

      app.get("/v1/universities/:id/employability", {
        schema: { tags: ["universities"], summary: "Aggregated graduate outcomes (minimum cohort size enforced)", security: [] },
        handler: async (req) => {
          const { id } = req.params as { id: string };
          const rows = await db.query<any>(
            "SELECT c.graduation_year, count(m.user_id)::int AS graduates FROM universities.cohorts c " +
              "LEFT JOIN universities.cohort_members m ON m.cohort_id = c.id WHERE c.institution_id = $1 " +
              "GROUP BY c.graduation_year ORDER BY c.graduation_year DESC", [id],
          );
          const published = rows.filter((r) => r.graduates >= 5);
          return {
            cohorts: published,
            suppressed: rows.length - published.length,
            note: "Statistics are withheld for cohorts smaller than 5 graduates to protect individual privacy.",
          };
        },
      });
    },
  });
  service.app.log.info("universities ready");
}

main().catch((err) => { log.error({ err }, "universities failed to start"); process.exit(1); });
