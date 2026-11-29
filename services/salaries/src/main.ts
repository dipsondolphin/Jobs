import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";
import {
  authHelpers, createDatabase, createService, createTokenVerifier, envInt, loadDotEnv,
  newId, optionalEnv, parse, registerInbox, runMigrations, sharedTablesSQL,
  startOutboxPublisher, createLogger, audit,
} from "@dexxa/kernel";

loadDotEnv();
const log = createLogger("salaries");
const PORT = envInt("SALARIES_PORT", 4013);
const SCHEMA = "salaries";
const MIN_SAMPLE = 5;
const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "migrations");

const PERIOD_TO_ANNUAL: Record<string, number> = { hour: 2080, day: 260, week: 52, month: 12, year: 1 };

function normalize(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

const SubmissionInput = z.object({
  jobTitle: z.string().min(2).max(120),
  industry: z.string().max(80).optional(),
  country: z.string().length(2),
  city: z.string().max(120).optional(),
  currency: z.string().length(3),
  amount: z.number().int().positive().max(1_000_000_000),
  period: z.enum(["hour", "day", "week", "month", "year"]).default("year"),
  experienceLevel: z.enum(["entry", "junior", "mid", "senior", "lead", "principal", "executive"]).optional(),
  employmentType: z.string().max(40).optional(),
  companySize: z.string().max(20).optional(),
  anonymous: z.boolean().default(true),
});

async function main() {
  const db = await createDatabase({ service: SCHEMA, dataDir: path.resolve("var/data/salaries") });
  await runMigrations(db, migrationsDir, SCHEMA);
  await db.exec(sharedTablesSQL(SCHEMA));

  const issuer = optionalEnv("JWT_ISSUER") ?? "http://127.0.0.1:4001";
  const identityUrl = optionalEnv("IDENTITY_URL") ?? "http://127.0.0.1:4001";
  const busUrl = optionalEnv("BUS_URL") ?? "http://127.0.0.1:4011";
  const internalSecret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
  const verifier = createTokenVerifier({ issuer, jwksUrl: identityUrl + "/.well-known/jwks.json" });
  const publisher = startOutboxPublisher({ db, schema: SCHEMA, service: SCHEMA, busUrl, secret: internalSecret });

  async function insert(input: {
    userId: string | null; source: string; jobTitle: string; industry?: string | null; country: string;
    city?: string | null; currency: string; amount: number; period: string; experienceLevel?: string | null;
    employmentType?: string | null; companySize?: string | null; verified: boolean; anonymous: boolean;
  }) {
    await db.query(
      "INSERT INTO salaries.submissions (id, user_id, source, job_title, normalized_title, industry, country, city, " +
        "currency, amount, period, experience_level, employment_type, company_size, verified, anonymous) " +
        "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)",
      [newId("sal"), input.userId, input.source, input.jobTitle, normalize(input.jobTitle),
       input.industry ?? null, input.country, input.city ?? null, input.currency, input.amount,
       input.period, input.experienceLevel ?? null, input.employmentType ?? null, input.companySize ?? null,
       input.verified, input.anonymous],
    );
  }

  async function benchmark(filters: { title?: string; country?: string; currency?: string; experience?: string }) {
    const where: string[] = ["1=1"];
    const params: unknown[] = [];
    if (filters.title) { params.push("%" + normalize(filters.title) + "%"); where.push("normalized_title LIKE $" + params.length); }
    if (filters.country) { params.push(filters.country); where.push("country = $" + params.length); }
    if (filters.currency) { params.push(filters.currency); where.push("currency = $" + params.length); }
    if (filters.experience) { params.push(filters.experience); where.push("experience_level = $" + params.length); }
    const clause = where.join(" AND ");
    const rows = await db.query<any>(
      "SELECT count(*)::int AS n, " +
        "percentile_cont(0.25) WITHIN GROUP (ORDER BY amount) AS p25, " +
        "percentile_cont(0.5) WITHIN GROUP (ORDER BY amount) AS median, " +
        "percentile_cont(0.75) WITHIN GROUP (ORDER BY amount) AS p75, " +
        "avg(amount) AS mean, min(amount) AS min, max(amount) AS max, " +
        "mode() WITHIN GROUP (ORDER BY period) AS period, mode() WITHIN GROUP (ORDER BY currency) AS currency " +
        "FROM salaries.submissions WHERE " + clause,
      params,
    );
    const row = rows[0] ?? {};
    const n = row.n ?? 0;
    if (n < MIN_SAMPLE) {
      return {
        suppressed: true, sampleSize: n, minimumSample: MIN_SAMPLE,
        note: "A benchmark requires at least " + MIN_SAMPLE + " submissions. Below that we withhold statistics to protect individual privacy.",
        submissionsNeeded: MIN_SAMPLE - n,
      };
    }
    return {
      suppressed: false, sampleSize: n, minimumSample: MIN_SAMPLE,
      currency: row.currency, period: row.period,
      p25: Math.round(Number(row.p25)), median: Math.round(Number(row.median)), p75: Math.round(Number(row.p75)),
      mean: Math.round(Number(row.mean)), min: row.min, max: row.max,
      annualisedMedian: Math.round(Number(row.median) * (PERIOD_TO_ANNUAL[row.period] ?? 1)),
    };
  }

  const service = await createService({
    name: "salaries",
    version: "1.0.0",
    port: PORT,
    description: "Salary submissions and privacy-thresholded market benchmarks.",
    checks: [{ name: "database", check: () => db.ping() }],
    onShutdown: async () => { publisher.stop(); await db.close(); },
    register: async (app) => {
      const helpers = authHelpers(verifier);

      registerInbox(app, {
        db, schema: SCHEMA, secret: internalSecret, service: SCHEMA,
        handlers: {
          "job.published": async (evt) => {
            const p = evt.payload as any;
            if (!p.salaryMin || !p.currency) return;
            const location = (p.locations && p.locations[0]) || {};
            if (!location.country) return;
            const exists = await db.query("SELECT 1 FROM salaries.submissions WHERE source = 'job_posting' AND user_id IS NULL AND job_title = $1 AND amount = $2 AND country = $3 LIMIT 1",
              [p.title, p.salaryMin, location.country]);
            if (exists.length) return;
            await insert({
              userId: null, source: "job_posting", jobTitle: p.title, industry: p.industry ?? null,
              country: location.country, city: location.city ?? null, currency: p.currency,
              amount: p.salaryMin, period: p.salaryPeriod ?? "year", experienceLevel: p.experienceLevel ?? null,
              employmentType: p.employmentType ?? null, verified: Boolean(p.companyVerified), anonymous: true,
            });
          },
        },
      });

      app.get("/v1/salaries/benchmark", {
        schema: { tags: ["salaries"], summary: "Benchmark with privacy threshold", security: [] },
        handler: async (req) => {
          const q = req.query as Record<string, string | undefined>;
          return benchmark({
            title: q.title, country: q.country?.toUpperCase(), currency: q.currency?.toUpperCase(), experience: q.experience,
          });
        },
      });

      app.get("/v1/salaries/titles", {
        schema: { tags: ["salaries"], summary: "Titles with data", security: [] },
        handler: async (req) => {
          const q = req.query as { country?: string; q?: string };
          const rows = await db.query(
            "SELECT job_title AS title, count(*)::int AS submissions, mode() WITHIN GROUP (ORDER BY currency) AS currency " +
              "FROM salaries.submissions WHERE ($1::text IS NULL OR country = $1) AND ($2::text IS NULL OR normalized_title LIKE '%' || lower($2) || '%') " +
              "GROUP BY job_title HAVING count(*) >= 2 ORDER BY submissions DESC LIMIT 20",
            [q.country?.toUpperCase() ?? null, q.q ? normalize(q.q) : null],
          );
          return { titles: rows };
        },
      });

      app.get("/v1/salaries/overview", {
        schema: { tags: ["salaries"], summary: "Aggregate coverage by country", security: [] },
        handler: async () => {
          const rows = await db.query(
            "SELECT country, count(*)::int AS submissions, count(DISTINCT normalized_title)::int AS titles " +
              "FROM salaries.submissions GROUP BY country ORDER BY submissions DESC",
          );
          const total = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM salaries.submissions");
          return { countries: rows, totalSubmissions: total[0]?.n ?? 0 };
        },
      });

      app.post("/v1/salaries/submissions", {
        schema: { tags: ["salaries"], summary: "Submit a salary (anonymous by default)" },
        config: { rateLimit: { max: 5, timeWindow: "1 hour" } },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const input = parse(SubmissionInput, req.body);
          await insert({
            userId: principal.userId, source: "candidate", jobTitle: input.jobTitle, industry: input.industry ?? null,
            country: input.country.toUpperCase(), city: input.city ?? null, currency: input.currency.toUpperCase(),
            amount: input.amount, period: input.period, experienceLevel: input.experienceLevel ?? null,
            employmentType: input.employmentType ?? null, companySize: input.companySize ?? null,
            verified: false, anonymous: input.anonymous,
          });
          await audit(db, SCHEMA, {
            actorId: principal.userId, action: "salary.submitted", resourceType: "salary",
            resourceId: input.jobTitle, requestId: req.id, metadata: { country: input.country, currency: input.currency },
          });
          reply.code(201);
          return { accepted: true, benchmark: await benchmark({ title: input.jobTitle, country: input.country.toUpperCase() }) };
        },
      });
    },
  });
  service.app.log.info("salaries ready");
}

main().catch((err) => { log.error({ err }, "salaries failed to start"); process.exit(1); });
