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
  employer: z.string().max(160).optional(),
  sourceUrl: z.string().url().max(400).optional(),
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
  const fxCount = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM salaries.fx_rates");
  if ((fxCount[0]?.n ?? 0) === 0) {
    for (const [quote, rate] of [["NGN", 1600], ["GHS", 15], ["KES", 130], ["ZAR", 18], ["GBP", 0.79], ["EUR", 0.92]] as Array<[string, number]>) {
      await upsertFx("USD", quote, rate, "seed");
    }
  }

  const verifier = createTokenVerifier({ issuer, jwksUrl: identityUrl + "/.well-known/jwks.json" });
  const publisher = startOutboxPublisher({ db, schema: SCHEMA, service: SCHEMA, busUrl, secret: internalSecret });

  const FX_SEED: Array<[string, string, number]> = [["USD","NGN",1600],["USD","GHS",15],["USD","KES",130],["USD","ZAR",18],["USD","GBP",0.79],["USD","EUR",0.92]];

  async function upsertFx(base: string, quote: string, rate: number, source = "manual") {
    await db.query(
      "INSERT INTO salaries.fx_rates (id, base, quote, rate, as_of, source) VALUES ($1,$2,$3,$4,current_date,$5) " +
        "ON CONFLICT (base, quote, as_of) DO UPDATE SET rate = $4, source = $5",
      [newId("fx"), base, quote, rate, source],
    );
  }

  async function latestRates(): Promise<Record<string, number>> {
    const rows = await db.query<any>("SELECT DISTINCT ON (base, quote) base, quote, rate FROM salaries.fx_rates ORDER BY base, quote, as_of DESC");
    const rates: Record<string, number> = {};
    for (const row of rows) rates[row.base + ":" + row.quote] = Number(row.rate);
    return rates;
  }

  async function insert(input: {
    userId: string | null; source: string; jobTitle: string; industry?: string | null; country: string;
    city?: string | null; currency: string; amount: number; period: string; experienceLevel?: string | null;
    employmentType?: string | null; companySize?: string | null; verified: boolean; anonymous: boolean;
    employer?: string | null; verifiedBy?: string | null; sourceUrl?: string | null;
  }) {
    await db.query(
      "INSERT INTO salaries.submissions (id, user_id, source, job_title, normalized_title, industry, country, city, " +
        "currency, amount, period, experience_level, employment_type, company_size, verified, anonymous, employer, verified_by, verified_at, source_url) " +
        "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18, CASE WHEN $15 THEN now() ELSE NULL END, $19)",
      [newId("sal"), input.userId, input.source, input.jobTitle, normalize(input.jobTitle),
       input.industry ?? null, input.country, input.city ?? null, input.currency, input.amount,
       input.period, input.experienceLevel ?? null, input.employmentType ?? null, input.companySize ?? null,
       input.verified, input.anonymous, input.employer ?? null, input.verifiedBy ?? null, input.sourceUrl ?? null],
    );
  }

  const TAX_PACKS: Record<string, any> = {
    NG: {
      version: "NG-PAYE-2024", effectiveFrom: "2024-01-01", currency: "NGN", pensionRate: 0.08,
      bands: [ { upTo: 300000, rate: 0.07 }, { upTo: 600000, rate: 0.11 }, { upTo: 1100000, rate: 0.15 },
               { upTo: 1600000, rate: 0.19 }, { upTo: 3200000, rate: 0.21 }, { upTo: Infinity, rate: 0.24 } ],
    },
    GB: {
      version: "UK-IT-2024", effectiveFrom: "2024-04-06", currency: "GBP", pensionRate: 0.05, allowance: 12570,
      bands: [ { upTo: 50270, rate: 0.20 }, { upTo: 125140, rate: 0.40 }, { upTo: Infinity, rate: 0.45 } ],
    },
    US: {
      version: "US-FED-2024", effectiveFrom: "2024-01-01", currency: "USD", pensionRate: 0, allowance: 14600,
      bands: [ { upTo: 11600, rate: 0.10 }, { upTo: 47150, rate: 0.12 }, { upTo: 100525, rate: 0.22 },
               { upTo: 191950, rate: 0.24 }, { upTo: Infinity, rate: 0.32 } ],
    },
  };

  function computeTax(country: string, annual: number, pensionOverride?: number) {
    const pack = TAX_PACKS[country];
    if (!pack) throw unprocessable("No tax rule pack for " + country + "; add a versioned pack before enabling this jurisdiction");
    const pensionRate = pensionOverride !== undefined ? Math.min(Math.max(pensionOverride, 0), 20) / 100 : pack.pensionRate;
    const pension = Math.round(annual * pensionRate);
    const taxable = Math.max(0, annual - pension - (pack.allowance ?? 0));
    let remaining = taxable; let previous = 0; let tax = 0; const breakdown: any[] = [];
    for (const band of pack.bands) {
      const slice = Math.max(0, Math.min(remaining, band.upTo - previous));
      if (slice > 0) { const amount = Math.round(slice * band.rate); tax += amount; breakdown.push({ from: previous, to: band.upTo === Infinity ? null : band.upTo, rate: band.rate, taxable: slice, tax: amount }); }
      remaining -= slice; previous = band.upTo;
      if (remaining <= 0) break;
    }
    return { country, annual, pensionRate, pension, allowance: pack.allowance ?? 0, taxableIncome: taxable, tax, net: annual - pension - tax,
      monthlyNet: Math.round((annual - pension - tax) / 12), breakdown, effectiveRate: annual ? Math.round((tax / annual) * 10000) / 10000 : 0,
      ruleVersion: pack.version, effectiveFrom: pack.effectiveFrom, note: "Indicative estimate using simplified rules. Not tax advice." };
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

      app.get("/v1/salaries/trends", {
        schema: { tags: ["salaries"], summary: "Monthly median trend", security: [] },
        handler: async (req) => {
          const q = req.query as { title?: string; country?: string; months?: string };
          const months = Math.min(Math.max(Number(q.months) || 12, 3), 36);
          const params: unknown[] = [];
          let clause = "1=1";
          if (q.title) { params.push("%" + normalize(q.title) + "%"); clause += " AND normalized_title LIKE $" + params.length; }
          if (q.country) { params.push(q.country.toUpperCase()); clause += " AND country = $" + params.length; }
          const rows = await db.query(
            "SELECT to_char(date_trunc('month', created_at), 'YYYY-MM') AS month, count(*)::int AS n, " +
              "round(percentile_cont(0.5) WITHIN GROUP (ORDER BY amount))::int AS median, " +
              "mode() WITHIN GROUP (ORDER BY currency) AS currency " +
              "FROM salaries.submissions WHERE " + clause + " AND created_at > now() - ($" + (params.length + 1) + " || ' months')::interval " +
              "GROUP BY 1 ORDER BY 1",
            [...params, String(months)],
          );
          return { months: rows, suppressed: rows.some((row: any) => row.n < 5), note: "Months with fewer than 5 submissions are shown for transparency but must not be treated as benchmarks." };
        },
      });

      app.get("/v1/salaries/convert", {
        schema: { tags: ["salaries"], summary: "Currency conversion using stored FX rates", security: [] },
        handler: async (req) => {
          const q = req.query as { amount?: string; from?: string; to?: string };
          const amount = Number(q.amount);
          if (!Number.isFinite(amount) || amount <= 0) throw unprocessable("amount must be a positive number");
          const from = String(q.from ?? "NGN").toUpperCase();
          const to = String(q.to ?? "USD").toUpperCase();
          const rates = await latestRates();
          const staticRates: Record<string, number> = { USD: 1, NGN: 1600, GHS: 15, KES: 130, ZAR: 18, GBP: 0.79, EUR: 0.92 };
          const usdTo = (currency: string) => rates["USD:" + currency] ?? (currency === "USD" ? 1 : undefined) ?? staticRates[currency];
          const usdFrom = (currency: string) => rates["USD:" + currency] ?? (currency === "USD" ? 1 : undefined) ?? staticRates[currency];
          const toUsd = usdFrom(from); const fromUsd = usdTo(to);
          if (!toUsd || !fromUsd) throw unprocessable("Unsupported currency pair");
          const rate = fromUsd / toUsd;
          return { amount, from, to, converted: Math.round(amount * rate * 100) / 100, rate: Math.round(rate * 10000) / 10000,
            asOf: new Date().toISOString().slice(0, 10), source: Object.keys(rates).length ? "stored_fx_rates" : "static_reference_table",
            note: "Rates are stored with an effective date; a live provider feed can update them without code changes." };
        },
      });

      app.get("/v1/salaries/fx", {
        schema: { tags: ["salaries"], summary: "Current FX rate table", security: [] },
        handler: async () => ({ rates: await latestRates(), base: "USD" }),
      });

      app.post("/v1/salaries/fx", {
        schema: { tags: ["salaries"], summary: "Override an FX rate (administrator)" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          const input = parse(z.object({ base: z.string().length(3), quote: z.string().length(3), rate: z.number().positive() }), req.body);
          await upsertFx(input.base.toUpperCase(), input.quote.toUpperCase(), input.rate, "manual_override");
          reply.code(201);
          return { base: input.base.toUpperCase(), quote: input.quote.toUpperCase(), rate: input.rate };
        },
      });

      app.get("/v1/salaries/tax", {
        schema: { tags: ["salaries"], summary: "Gross-to-net calculation using versioned jurisdiction packs", security: [] },
        handler: async (req) => {
          const q = req.query as { annual?: string; country?: string; pensionRate?: string };
          const annual = Number(q.annual);
          if (!Number.isFinite(annual) || annual < 0 || annual > 1_000_000_000) throw unprocessable("annual must be a non-negative number");
          const country = String(q.country ?? "NG").toUpperCase();
          const pensionOverride = q.pensionRate !== undefined ? Number(q.pensionRate) : undefined;
          return computeTax(country, annual, pensionOverride);
        },
      });

      app.get("/v1/salaries/tax-packs", {
        schema: { tags: ["salaries"], summary: "Available tax rule packs", security: [] },
        handler: async () => ({
          packs: Object.entries(TAX_PACKS).map(([country, pack]: any) => ({ country, version: pack.version, effectiveFrom: pack.effectiveFrom, currency: pack.currency })),
          note: "Each pack is versioned; effective dates are shown to callers.",
        }),
      });

      app.get("/v1/salaries/compare", {
        schema: { tags: ["salaries"], summary: "Where an offer sits against the market", security: [] },
        handler: async (req) => {
          const q = req.query as { title?: string; country?: string; amount?: string };
          const amount = Number(q.amount);
          if (!Number.isFinite(amount) || amount <= 0) throw unprocessable("amount must be positive");
          const bm: any = await benchmark({ title: q.title, country: q.country?.toUpperCase() });
          if (bm.suppressed) return { ...bm, comparison: null };
          const position = amount <= bm.p25 ? "below_market" : amount >= bm.p75 ? "above_market" : "within_market";
          return { ...bm, offer: amount, position, guidance: position === "below_market" ? "The offer sits below the 25th percentile for this market." : position === "above_market" ? "The offer sits above the 75th percentile for this market." : "The offer sits within the interquartile range." };
        },
      });

      app.get("/v1/salaries/cost-of-living", {
        schema: { tags: ["salaries"], summary: "Reference cost-of-living index", security: [] },
        handler: async (req) => {
          const city = String((req.query as any).city ?? "").toLowerCase();
          const CITIES: Record<string, { country: string; index: number }> = {
            lagos: { country: "NG", index: 52 }, abuja: { country: "NG", index: 50 }, accra: { country: "GH", index: 48 },
            nairobi: { country: "KE", index: 45 }, "cape town": { country: "ZA", index: 58 }, london: { country: "GB", index: 100 },
            "new york": { country: "US", index: 130 },
          };
          const match = CITIES[city];
          if (!match) throw notFound("No cost-of-living reference for that city");
          return { city, ...match, base: "London = 100", effectiveDate: "2026-01-01", note: "Reference index only; source data must be licensed before commercial use." };
        },
      });

      app.get("/v1/salaries/employer-benchmarks", {
        schema: { tags: ["salaries"], summary: "Verified employer compensation benchmarks", security: [] },
        handler: async (req) => {
          const q = req.query as { employer?: string; country?: string };
          if (!q.employer) throw unprocessable("employer is required");
          const rows = await db.query<any>(
            "SELECT count(*)::int AS n, round(percentile_cont(0.5) WITHIN GROUP (ORDER BY amount))::int AS median, " +
              "mode() WITHIN GROUP (ORDER BY currency) AS currency, mode() WITHIN GROUP (ORDER BY period) AS period, " +
              "bool_and(verified) AS all_verified FROM salaries.submissions " +
              "WHERE employer ILIKE '%' || $1 || '%' AND ($2::text IS NULL OR country = $2) AND amount > 0",
            [q.employer, q.country?.toUpperCase() ?? null],
          );
          const row = rows[0] ?? {}; const n = row.n ?? 0;
          if (n < MIN_SAMPLE) return { suppressed: true, sampleSize: n, minimumSample: MIN_SAMPLE, note: "Insufficient verified submissions for this employer." };
          return { suppressed: false, employer: q.employer, sampleSize: n, median: row.median, currency: row.currency, period: row.period, allVerified: row.all_verified };
        },
      });

      app.get("/v1/salaries/quality", {
        schema: { tags: ["salaries"], summary: "Data quality and freshness indicators", security: [] },
        handler: async (req) => {
          const q = req.query as { title?: string; country?: string };
          const params: unknown[] = []; let clause = "1=1";
          if (q.title) { params.push("%" + normalize(q.title) + "%"); clause += " AND normalized_title LIKE $" + params.length; }
          if (q.country) { params.push(q.country.toUpperCase()); clause += " AND country = $" + params.length; }
          const rows = await db.query<any>(
            "SELECT count(*)::int AS n, count(*) FILTER (WHERE verified)::int AS verified, " +
              "max(created_at) AS last_updated, count(*) FILTER (WHERE source = 'job_posting')::int AS from_postings " +
              "FROM salaries.submissions WHERE " + clause, params,
          );
          const row = rows[0] ?? {};
          return { sampleSize: row.n ?? 0, verifiedShare: row.n ? Math.round(((row.verified ?? 0) / row.n) * 100) / 100 : 0,
            lastUpdated: row.last_updated, fromJobPostings: row.from_postings ?? 0,
            freshnessDays: row.last_updated ? Math.floor((Date.now() - new Date(row.last_updated).getTime()) / 86400000) : null };
        },
      });

      app.get("/v1/salaries/negotiation", {
        schema: { tags: ["salaries"], summary: "Negotiation guidance derived from the benchmark", security: [] },
        handler: async (req) => {
          const q = req.query as { title?: string; country?: string; offer?: string };
          const bm: any = await benchmark({ title: q.title, country: q.country?.toUpperCase() });
          if (bm.suppressed) return { ...bm, guidance: null };
          const offer = q.offer ? Number(q.offer) : null;
          const anchors = { target: bm.p75, walkAway: bm.p25, market: bm.median };
          const guidance = [
            "Anchor on the 75th percentile (" + bm.p75 + " " + bm.currency + ") with evidence of scope and outcomes.",
            "The median for this market is " + bm.median + "; the 25th percentile is " + bm.p25 + ".",
            offer && offer < bm.p25 ? "The current offer is below the market floor; ask for the 25th–50th percentile band." : "Use total compensation (bonus, equity, pension) when base salary is capped.",
          ];
          return { ...bm, offer, anchors, guidance };
        },
      });

      app.get("/v1/salaries/export", {
        schema: { tags: ["salaries"], summary: "Premium CSV export for authorised users" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "analytics.read");
          const q = req.query as { title?: string; country?: string };
          const params: unknown[] = []; let clause = "1=1";
          if (q.title) { params.push("%" + normalize(q.title) + "%"); clause += " AND normalized_title LIKE $" + params.length; }
          if (q.country) { params.push(q.country.toUpperCase()); clause += " AND country = $" + params.length; }
          const rows = await db.query<any>(
            "SELECT job_title, employer, country, city, currency, amount, period, experience_level, verified, created_at " +
              "FROM salaries.submissions WHERE " + clause + " ORDER BY created_at DESC LIMIT 5000", params,
          );
          if (rows.length < MIN_SAMPLE) throw unprocessable("Not enough submissions to export a benchmark dataset");
          const header = "job_title,employer,country,city,currency,amount,period,experience_level,verified,created_at";
          const csv = [header, ...rows.map((row) => [row.job_title, row.employer ?? "", row.country, row.city ?? "", row.currency, row.amount, row.period, row.experience_level ?? "", row.verified, new Date(row.created_at).toISOString()].map((value) => '"' + String(value).replace(/"/g, '""') + '"').join(","))].join("\n");
          reply.header("content-type", "text/csv; charset=utf-8").header("content-disposition", 'attachment; filename="salary-benchmarks.csv"');
          return reply.send(csv);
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
            verified: ["employer_owner", "employer_admin", "recruiter"].some((role) => principal.roles.includes(role)) && Boolean(input.employer),
            verifiedBy: ["employer_owner", "employer_admin", "recruiter"].some((role) => principal.roles.includes(role)) ? principal.userId : null,
            anonymous: input.anonymous, employer: input.employer ?? null, sourceUrl: input.sourceUrl ?? null,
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
