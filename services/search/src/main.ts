import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";
import {
  createDatabase, createService, createTokenVerifier, authHelpers, emitEvent, envInt, loadDotEnv,
  optionalEnv, registerInbox, runMigrations, requirePermission, sharedTablesSQL, startOutboxPublisher,
  createLogger, decodeCursor, encodeCursor, newId, parse, unauthorized,
  backgroundWorkersEnabled,
} from "@dexxa/kernel";

loadDotEnv();
const log = createLogger("search");
const PORT = envInt("SEARCH_PORT", 4004);
const SCHEMA = "search";
const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "migrations");

interface SearchFilters {
  q?: string;
  country?: string;
  city?: string;
  remote?: boolean;
  employmentType?: string[];
  experienceLevel?: string[];
  minSalary?: number;
  currency?: string;
  salaryPeriod?: string;
  visaSponsorship?: boolean;
  relocationSupport?: boolean;
  companyVerified?: boolean;
  maxSalary?: number;
  graduateFriendly?: boolean;
  tsQuery?: string;
  locale?: string;
  industry?: string;
  postedWithinHours?: number;
  sort?: "relevance" | "recent" | "salary";
}

function buildWhere(f: SearchFilters): { clause: string; params: unknown[] } {
  const params: unknown[] = [];
  const parts: string[] = [];
  const add = (sql: string, value: unknown) => { params.push(value); parts.push(sql.replace("$?", "$" + params.length)); };

  if (f.locale && f.locale !== "en" && f.q) {
    params.push(f.locale);
    const loc = "$" + params.length;
    params.push(f.q);
    const qp = "$" + params.length;
    parts.push("to_tsvector('simple', coalesce(d.payload->'translations'->" + loc + "->>'title','') || ' ' || coalesce(d.payload->'translations'->" + loc + "->>'description','')) @@ websearch_to_tsquery('simple', " + qp + ")");
  } else if (f.tsQuery) add("d.search_vector @@ to_tsquery('simple', $?)", f.tsQuery);
  else if (f.q) add("d.search_vector @@ websearch_to_tsquery('simple', $?)", f.q);
  if (f.country) add("d.country = $?", f.country);
  if (f.city) add("lower(d.city) = lower($?)", f.city);
  if (f.remote === true) parts.push("d.is_remote = true");
  if (f.employmentType?.length) add("d.employment_type = ANY($?)", f.employmentType);
  if (f.experienceLevel?.length) add("d.experience_level = ANY($?)", f.experienceLevel);
  if (f.industry) add("d.industry = $?", f.industry);
  if (f.minSalary !== undefined) add("COALESCE(d.salary_max, d.salary_min) >= $?", f.minSalary);
  if (f.currency) add("d.currency = $?", f.currency);
  if (f.salaryPeriod) add("d.salary_period = $?", f.salaryPeriod);
  if (f.visaSponsorship) parts.push("d.visa_sponsorship = true");
  if (f.relocationSupport) parts.push("(d.payload->>'relocationSupport')::boolean = true");
  if (f.companyVerified) parts.push("d.company_verified = true");
  if (f.maxSalary !== undefined) add("COALESCE(d.salary_min, d.salary_max) <= $?", f.maxSalary);
  if (f.benefits?.length) add("d.payload->'benefits' ?| $?", f.benefits);
  if (f.companySize) add("d.payload->>'companySize' = $?", f.companySize);
  if (f.radiusKm && f.nearCity) {
    params.push(f.nearCity, f.radiusKm);
    const near = "$" + (params.length - 1);
    const radius = "$" + params.length;
    parts.push("EXISTS (SELECT 1 FROM search.geo_cities g, (SELECT lat, lng FROM search.geo_cities WHERE lower(city) = lower(" + near + ") LIMIT 1) t " +
      "WHERE lower(g.city) = lower(d.city) AND 6371 * acos(LEAST(1, GREATEST(-1, " +
      "sin(radians(g.lat)) * sin(radians(t.lat)) + cos(radians(g.lat)) * cos(radians(t.lat)) * cos(radians(g.lng - t.lng))))) <= " + radius + ")");
  }
  if (f.graduateFriendly) parts.push("d.is_graduate_friendly = true");
  if (f.postedWithinHours) add("d.posted_at > now() - ($? || ' hours')::interval", String(f.postedWithinHours));
  parts.push("(d.closes_at IS NULL OR d.closes_at > now())");

  return { clause: "WHERE " + parts.join(" AND "), params };
}

const SYNONYM_SEED: Array<[string, string[]]> = [
  ["developer", ["engineer", "programmer", "software engineer"]],
  ["engineer", ["developer", "programmer"]],
  ["software engineer", ["developer", "engineer"]],
  ["dev", ["developer", "engineer"]],
  ["accountant", ["accounting", "finance"]],
  ["finance", ["accountant", "accounting"]],
  ["sales", ["business development", "account executive"]],
  ["nurse", ["nursing", "clinician"]],
  ["driver", ["chauffeur", "logistics"]],
  ["teacher", ["tutor", "educator"]],
  ["designer", ["ux", "ui", "product designer"]],
  ["product manager", ["product owner", "pm"]],
  ["marketer", ["marketing", "growth"]],
  ["hr", ["human resources", "people"]],
  ["data analyst", ["analytics", "business intelligence"]],
  ["devops", ["sre", "platform engineer", "infrastructure"]],
];

function levenshtein(a: string, b: string): number {
  const rows = a.length + 1; const cols = b.length + 1;
  const matrix = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let i = 1; i < rows; i++) matrix[i]![0] = i;
  for (let j = 1; j < cols; j++) matrix[0]![j] = j;
  for (let i = 1; i < rows; i++) for (let j = 1; j < cols; j++) {
    matrix[i]![j] = Math.min(matrix[i - 1]![j]! + 1, matrix[i]![j - 1]! + 1, matrix[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return matrix[rows - 1]![cols - 1]!;
}

async function main() {
  const db = await createDatabase({ service: SCHEMA, dataDir: path.resolve("var/data/search") });
  await runMigrations(db, migrationsDir, SCHEMA);
  await db.exec(sharedTablesSQL(SCHEMA));

  const issuer = optionalEnv("JWT_ISSUER") ?? "http://127.0.0.1:4001";
  const identityUrl = optionalEnv("IDENTITY_URL") ?? "http://127.0.0.1:4001";
  const internalSecret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
  const busUrl = optionalEnv("BUS_URL") ?? "http://127.0.0.1:4011";
  const GEO_SEED: Array<[string, string, number, number]> = [
    ["Lagos", "NG", 6.5244, 3.3792], ["Abuja", "NG", 9.0765, 7.3986], ["Port Harcourt", "NG", 4.8156, 7.0498],
    ["Kano", "NG", 12.0022, 8.592], ["Ibadan", "NG", 7.3775, 3.947], ["Enugu", "NG", 6.4402, 7.4943],
    ["Accra", "GH", 5.6037, -0.187], ["Nairobi", "KE", -1.2921, 36.8219], ["Kampala", "UG", 0.3476, 32.5825],
    ["Johannesburg", "ZA", -26.2041, 28.0473], ["Cape Town", "ZA", -33.9249, 18.4241],
    ["London", "GB", 51.5074, -0.1278], ["Manchester", "GB", 53.4808, -2.2426], ["Birmingham", "GB", 52.4862, -1.8904],
    ["New York", "US", 40.7128, -74.006], ["San Francisco", "US", 37.7749, -122.4194], ["Austin", "US", 30.2672, -97.7431],
    ["Toronto", "CA", 43.6532, -79.3832], ["Berlin", "DE", 52.52, 13.405], ["Paris", "FR", 48.8566, 2.3522],
    ["Dubai", "AE", 25.2048, 55.2708], ["Amsterdam", "NL", 52.3676, 4.9041], ["Lisbon", "PT", 38.7223, -9.1393],
  ];
  const geoCount = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM search.geo_cities");
  if ((geoCount[0]?.n ?? 0) === 0) {
    for (const [city, country, lat, lng] of GEO_SEED) {
      await db.query("INSERT INTO search.geo_cities (city, country, lat, lng) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING", [city, country, lat, lng]);
    }
  }

  for (const [term, expansion] of SYNONYM_SEED) {
    await db.query("INSERT INTO search.synonyms (id, term, expansion) VALUES ($1,$2,$3) ON CONFLICT (term, locale) DO NOTHING", [newId("syn"), term, expansion]);
  }

  const verifier = createTokenVerifier({ issuer, jwksUrl: identityUrl + "/.well-known/jwks.json" });
  const publisher = startOutboxPublisher({ db, schema: SCHEMA, service: SCHEMA, busUrl, secret: internalSecret });

  async function upsertDocument(doc: any) {
    const primary = (doc.locations && doc.locations[0]) || {};
    doc = { ...doc, postedAt: doc.postedAt ?? doc.publishedAt ?? new Date().toISOString() };
    await db.query(
      "INSERT INTO search.job_documents (id, payload, title, description, company_name, company_verified, skills, " +
        "employment_type, arrangement, experience_level, industry, country, city, is_remote, salary_min, salary_max, " +
        "currency, salary_period, is_graduate_friendly, visa_sponsorship, posted_at, closes_at, search_vector, updated_at) " +
        "VALUES ($1,$2::jsonb,$3,$4,$5,$6,$7::text[],$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22," +
        "setweight(to_tsvector('simple', coalesce($3,'')), 'A') || " +
        "setweight(to_tsvector('simple', coalesce($5,'')), 'B') || " +
        "setweight(to_tsvector('simple', coalesce(array_to_string($7::text[], ' '),'')), 'B') || " +
        "setweight(to_tsvector('simple', coalesce($4,'')), 'C'), now()) " +
        "ON CONFLICT (id) DO UPDATE SET payload = $2::jsonb, title = $3, description = $4, company_name = $5, " +
        "company_verified = $6, skills = $7::text[], employment_type = $8, arrangement = $9, experience_level = $10, " +
        "industry = $11, country = $12, city = $13, is_remote = $14, salary_min = $15, salary_max = $16, currency = $17, " +
        "salary_period = $18, is_graduate_friendly = $19, visa_sponsorship = $20, posted_at = $21, closes_at = $22, " +
        "search_vector = EXCLUDED.search_vector, updated_at = now()",
      [doc.id, JSON.stringify(doc), doc.title, doc.description, doc.companyName ?? "Confidential employer",
       Boolean(doc.companyVerified), doc.skills ?? [], doc.employmentType, doc.arrangement, doc.experienceLevel,
       doc.industry ?? null, primary.country ?? null, primary.city ?? null, Boolean(primary.isRemote),
       doc.salaryMin ?? null, doc.salaryMax ?? null, doc.currency ?? null, doc.salaryPeriod ?? null,
       Boolean(doc.isGraduateFriendly), Boolean(doc.visaSponsorship), doc.publishedAt ?? new Date().toISOString(),
       doc.closesAt ?? null],
    );
  }

  const service = await createService({
    name: "search",
    version: "1.0.0",
    port: PORT,
    description: "Full-text job search, ranking, facets, autocomplete and saved-query analytics.",
    checks: [{ name: "database", check: () => db.ping() }],
    onShutdown: async () => { publisher.stop(); await db.close(); },
    register: async (app) => {
      const helpers = authHelpers(verifier);

      registerInbox(app, {
        db, schema: SCHEMA, secret: internalSecret, service: SCHEMA,
        handlers: {
          "job.published": async (evt) => upsertDocument(evt.payload),
          "job.updated": async (evt) => {
            if (evt.payload.status === "paused" || evt.payload.status === "closed") {
              await db.query("DELETE FROM search.job_documents WHERE id = $1", [evt.aggregateId]);
            } else {
              await upsertDocument(evt.payload);
            }
          },
          "job.closed": async (evt) => {
            await db.query("DELETE FROM search.job_documents WHERE id = $1", [evt.aggregateId]);
          },
          "job.expired": async (evt) => {
            await db.query("DELETE FROM search.job_documents WHERE id = $1", [evt.aggregateId]);
          },
          "employer.updated": async (evt) => {
            await db.query(
              "UPDATE search.job_documents SET company_name = $2, company_verified = $3, updated_at = now() " +
                "WHERE payload->>'organisationId' = $1",
              [evt.payload.organisationId, evt.payload.name ?? "Employer", Boolean(evt.payload.verified)],
            );
          },
        },
      });

      app.get("/v1/admin/search/synonyms", {
        schema: { tags: ["admin"], summary: "Search synonym dictionary" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          return { synonyms: await db.query("SELECT id, term, expansion, locale FROM search.synonyms ORDER BY term") };
        },
      });

      app.post("/v1/admin/search/synonyms", {
        schema: { tags: ["admin"], summary: "Create or replace a synonym" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          const input = parse(z.object({ term: z.string().min(2).max(60), expansion: z.array(z.string().min(2).max(60)).min(1).max(10), locale: z.string().min(2).max(10).default("en") }), req.body);
          await db.query(
            "INSERT INTO search.synonyms (id, term, expansion, locale) VALUES ($1,$2,$3,$4) ON CONFLICT (term, locale) DO UPDATE SET expansion = $3",
            [newId("syn"), input.term.toLowerCase(), input.expansion.map((value) => value.toLowerCase()), input.locale]);
          reply.code(201);
          return { term: input.term.toLowerCase(), expansion: input.expansion };
        },
      });

      app.get("/v1/admin/search/ranking", {
        schema: { tags: ["admin"], summary: "Ranking weights" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          const rows = await db.query<any>("SELECT weights FROM search.ranking_config LIMIT 1");
          return { weights: rows[0]?.weights ?? { title: 1.0, company: 0.6, description: 0.3, recencyBoost: 0.15, recencyDays: 14 } };
        },
      });

      app.put("/v1/admin/search/ranking", {
        schema: { tags: ["admin"], summary: "Update ranking weights" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "admin.config");
          const input = parse(z.object({
            title: z.number().min(0).max(5).default(1), company: z.number().min(0).max(5).default(0.6),
            description: z.number().min(0).max(5).default(0.3), recencyBoost: z.number().min(0).max(2).default(0.15),
            recencyDays: z.number().int().min(1).max(365).default(14),
          }), req.body);
          await db.query(
            "INSERT INTO search.ranking_config (id, weights) VALUES ('default', $1::jsonb) ON CONFLICT (id) DO UPDATE SET weights = $1::jsonb, updated_at = now()",
            [JSON.stringify(input)]);
          return { weights: input };
        },
      });

      app.post("/v1/search/saved", {
        schema: { tags: ["saved-searches"], summary: "Save a search and optionally enable alerts" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({
            name: z.string().trim().min(2).max(80),
            query: z.record(z.union([z.string(), z.number(), z.boolean(), z.null()])).default({}),
            frequency: z.enum(["instant", "daily", "weekly"]).default("daily"),
            alertEnabled: z.boolean().default(true),
          }), req.body);
          const count = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM search.saved_searches WHERE user_id = $1", [principal.userId]);
          if ((count[0]?.n ?? 0) >= 25) {
            reply.code(400);
            return { code: "too_many_saved_searches", detail: "You can keep up to 25 saved searches." };
          }
          const id = newId("ss");
          await db.query(
            "INSERT INTO search.saved_searches (id, user_id, name, query, alert_enabled, frequency) VALUES ($1,$2,$3,$4::jsonb,$5,$6)",
            [id, principal.userId, input.name, JSON.stringify(input.query), input.alertEnabled, input.frequency],
          );
          reply.code(201);
          return { id, name: input.name };
        },
      });

      app.get("/v1/search/saved", {
        schema: { tags: ["saved-searches"], summary: "My saved searches" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query(
            "SELECT id, name, query, alert_enabled, frequency, last_run_at, last_match_count, created_at " +
              "FROM search.saved_searches WHERE user_id = $1 ORDER BY created_at DESC", [principal.userId],
          );
          return { savedSearches: rows };
        },
      });

      app.patch("/v1/search/saved/:id", {
        schema: { tags: ["saved-searches"], summary: "Rename or toggle alerts on a saved search" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const { id } = req.params as { id: string };
          const input = parse(z.object({
            name: z.string().trim().min(2).max(80).optional(),
            alertEnabled: z.boolean().optional(),
            frequency: z.enum(["instant", "daily", "weekly"]).optional(),
          }), req.body);
          const rows = await db.query<{ user_id: string }>("SELECT user_id FROM search.saved_searches WHERE id = $1", [id]);
          if (!rows[0] || rows[0].user_id !== principal.userId) throw unauthorized("Saved search not found");
          await db.query(
            "UPDATE search.saved_searches SET name = COALESCE($2, name), alert_enabled = COALESCE($3, alert_enabled), " +
              "frequency = COALESCE($4, frequency), updated_at = now() WHERE id = $1",
            [id, input.name ?? null, input.alertEnabled ?? null, input.frequency ?? null],
          );
          return { ok: true };
        },
      });

      app.delete("/v1/search/saved/:id", {
        schema: { tags: ["saved-searches"], summary: "Delete a saved search" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const { id } = req.params as { id: string };
          await db.query("DELETE FROM search.saved_searches WHERE id = $1 AND user_id = $2", [id, principal.userId]);
          return { ok: true };
        },
      });

      app.post("/v1/search/saved/:id/run", {
        schema: { tags: ["saved-searches"], summary: "Run a saved search now (also emits an alert if enabled)" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const { id } = req.params as { id: string };
          const rows = await db.query<any>("SELECT * FROM search.saved_searches WHERE id = $1", [id]);
          const saved = rows[0];
          if (!saved || saved.user_id !== principal.userId) throw unauthorized("Saved search not found");
          const query = saved.query ?? {};
          const filters: SearchFilters = {
            q: query.q, country: query.country?.toUpperCase(), city: query.city,
            remote: query.remote === true || query.remote === "true",
            employmentType: typeof query.employmentType === "string" ? query.employmentType.split(",") : undefined,
            experienceLevel: typeof query.experienceLevel === "string" ? query.experienceLevel.split(",") : undefined,
            minSalary: query.minSalary ? Number(query.minSalary) : undefined,
            currency: query.currency?.toUpperCase(), salaryPeriod: query.salaryPeriod,
            sort: "recent",
          };
          const { clause, params } = buildWhere(filters);
          const jobs = await db.query<any>(
            "SELECT d.payload FROM search.job_documents d " + clause + " ORDER BY d.posted_at DESC LIMIT 20", params,
          );
          const total = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM search.job_documents d " + clause, params);
          await db.query(
            "UPDATE search.saved_searches SET last_run_at = now(), last_match_count = $2, updated_at = now() WHERE id = $1",
            [id, total[0]?.n ?? 0],
          );
          if (saved.alert_enabled) {
            await db.transaction(async (tx) => {
              await emitEvent(tx, SCHEMA, SCHEMA, {
                type: "job.alert.matched", aggregateType: "saved_search", aggregateId: id,
                payload: {
                  userId: principal.userId, savedSearchId: id, name: saved.name,
                  count: total[0]?.n ?? 0, query,
                  jobs: jobs.slice(0, 5).map((row) => ({ id: row.payload.id, title: row.payload.title, company: row.payload.companyName })),
                },
              });
            });
          }
          return { savedSearchId: id, total: total[0]?.n ?? 0, jobs: jobs.map((row) => row.payload) };
        },
      });

      app.get("/v1/search/jobs", {
        schema: { tags: ["search"], summary: "Search jobs with ranking, filters and facets", security: [] },
        handler: async (req) => {
          const q = req.query as Record<string, string | undefined>;
          const filters: SearchFilters = {
            q: q.q?.trim() || undefined,
            country: q.country?.toUpperCase(),
            city: q.city,
            remote: q.remote === "true",
            employmentType: q.employmentType ? q.employmentType.split(",") : undefined,
            experienceLevel: q.experienceLevel ? q.experienceLevel.split(",") : undefined,
            minSalary: q.minSalary ? Number(q.minSalary) : undefined,
            currency: q.currency?.toUpperCase(),
            salaryPeriod: q.salaryPeriod,
            visaSponsorship: q.visaSponsorship === "true",
            graduateFriendly: q.graduateFriendly === "true",
            industry: q.industry,
            postedWithinHours: q.postedWithinHours ? Number(q.postedWithinHours) : undefined,
            relocationSupport: q.relocationSupport === "true",
            companyVerified: q.companyVerified === "true",
            maxSalary: q.maxSalary ? Number(q.maxSalary) : undefined,
            nearCity: q.nearCity,
            radiusKm: q.radiusKm ? Number(q.radiusKm) : undefined,
            locale: q.locale,
            benefits: q.benefits ? q.benefits.split(',').map((value) => value.trim()).filter(Boolean) : undefined,
            companySize: q.companySize,
            locale: q.locale,
            sort: (q.sort as SearchFilters["sort"]) ?? "relevance",
          };
          if (filters.q && (!filters.locale || filters.locale === "en")) {
            const synonyms = await db.query<any>("SELECT term, expansion FROM search.synonyms WHERE locale = 'en'");
            const map = new Map<string, string[]>();
            for (const row of synonyms) map.set(String(row.term).toLowerCase(), (row.expansion ?? []).map((value: string) => value.toLowerCase()));
            const vocabRows = await db.query<any>("SELECT DISTINCT lower(x.word) AS word FROM search.job_documents d, LATERAL regexp_split_to_table(d.title, '\\s+') AS x(word) LIMIT 2000").catch(() => []);
            const vocabulary = vocabRows.map((row: any) => String(row.word)).filter((word: string) => word.length > 3);
            const terms = filters.q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
            const expandedTerms = terms.map((term) => {
              let corrected = term;
              if (vocabulary.length && !vocabulary.includes(term)) {
                let best = term; let distance = 3;
                for (const candidate of vocabulary) {
                  const current = levenshtein(term, candidate);
                  if (current < distance) { distance = current; best = candidate; }
                }
                if (distance <= 2) corrected = best;
              }
              const alternatives = [corrected, ...(map.get(corrected) ?? [])];
              return "(" + Array.from(new Set(alternatives)).map((value) => value.replace(/[^\p{L}\p{N}]/gu, "")).filter((value) => value.length > 1).map((value) => value + ":*").join(" | ") + ")";
            }).filter((value) => value !== "()");
            if (expandedTerms.length) {
              filters.tsQuery = expandedTerms.join(" & ");
              filters.q = undefined;
            }
          }
          const limit = Math.min(Number(q.limit) || 20, 50);
          const cursor = decodeCursor<{ offset: number }>(q.cursor);
          const offset = cursor?.offset ?? 0;
          let { clause, params } = buildWhere(filters);
          if (q.company) { params.push("%" + String(q.company) + "%"); clause += " AND d.company_name ILIKE $" + params.length; }

          let orderBy =
            filters.sort === "recent" ? "d.posted_at DESC"
            : filters.sort === "salary" ? "COALESCE(d.salary_max, d.salary_min) DESC NULLS LAST, d.posted_at DESC"
            : (filters.tsQuery || filters.q)
              ? "ts_rank_cd(d.search_vector, to_tsquery('simple', $1)) DESC, d.company_verified DESC, d.posted_at DESC"
              : "d.company_verified DESC, d.posted_at DESC";
          if (filters.locale && filters.locale !== "en") orderBy = "d.company_verified DESC, d.posted_at DESC";

          const rows = await db.query<any>(
            "SELECT d.payload, d.posted_at, d.company_verified FROM search.job_documents d " + clause +
              " ORDER BY " + orderBy + " LIMIT " + (limit + 1) + " OFFSET " + offset,
            params,
          );
          const totalRows = await db.query<{ n: number }>(
            "SELECT count(*)::int AS n FROM search.job_documents d " + clause, params,
          );

          const facet = async (column: string) => {
            const r = await db.query<any>(
              "SELECT " + column + " AS value, count(*)::int AS count FROM search.job_documents d " + clause +
                " AND " + column + " IS NOT NULL GROUP BY " + column + " ORDER BY count DESC LIMIT 12", params,
            );
            return r.map((x) => ({ value: String(x.value), count: x.count }));
          };

          if (filters.q && (!filters.locale || filters.locale === "en")) {
            await db.query(
              "INSERT INTO search.popular_queries (query, hits) VALUES ($1, 1) " +
                "ON CONFLICT (query) DO UPDATE SET hits = search.popular_queries.hits + 1, last_seen = now()",
              [filters.q.toLowerCase()],
            );
          }

          const hasMore = rows.length > limit;
          const page = rows.slice(0, limit);
          return {
            jobs: page.map((r) => r.payload),
            facets: {
              employmentType: await facet("d.employment_type"),
              arrangement: await facet("d.arrangement"),
              experienceLevel: await facet("d.experience_level"),
              country: await facet("d.country"),
              industry: await facet("d.industry"),
            },
            total: totalRows[0]?.n ?? 0,
            nextCursor: hasMore ? encodeCursor({ offset: offset + limit }) : null,
            page: { limit, offset },
          };
        },
      });

      app.get("/v1/search/suggest", {
        schema: { tags: ["search"], summary: "Autocomplete for titles and companies", security: [] },
        handler: async (req) => {
          const q = String((req.query as any).q ?? "").trim();
          if (q.length < 2) return { suggestions: [] };
          const rows = await db.query<any>(
            "SELECT title, company_name, count(*)::int AS n FROM search.job_documents " +
              "WHERE title ILIKE '%' || $1 || '%' OR company_name ILIKE '%' || $1 || '%' " +
              "GROUP BY title, company_name ORDER BY n DESC LIMIT 8", [q],
          );
          const titles = [...new Set(rows.map((r) => r.title))].slice(0, 5).map((t) => ({ type: "job_title", value: t }));
          const companies = [...new Set(rows.map((r) => r.company_name))].slice(0, 5).map((c) => ({ type: "company", value: c }));
          return { suggestions: [...titles, ...companies] };
        },
      });

      app.get("/v1/search/trending", {
        schema: { tags: ["search"], summary: "Trending searches across the platform", security: [] },
        handler: async () => {
          const rows = await db.query<any>(
            "SELECT query, hits FROM search.popular_queries ORDER BY hits DESC, last_seen DESC LIMIT 8",
          );
          return { trending: rows };
        },
      });

      app.get("/v1/search/stats", {
        schema: { tags: ["search"], summary: "Search index health", security: [] },
        handler: async () => {
          const rows = await db.query<any>(
            "SELECT count(*)::int AS documents, max(updated_at) AS last_indexed FROM search.job_documents",
          );
          return rows[0] ?? {};
        },
      });
    },
  });

  const FREQUENCY_MS: Record<string, number> = { instant: 5 * 60 * 1000, daily: 24 * 60 * 60 * 1000, weekly: 7 * 24 * 60 * 60 * 1000 };
  const alertTimer = setInterval(async () => {
    if (!backgroundWorkersEnabled()) return;
    try {
      const due = await db.query<any>(
        "SELECT * FROM search.saved_searches WHERE alert_enabled = true AND " +
          "(last_run_at IS NULL OR last_run_at < now() - (CASE frequency WHEN 'instant' THEN interval '5 minutes' " +
          "WHEN 'weekly' THEN interval '7 days' ELSE interval '24 hours' END)) LIMIT 20",
      );
      for (const saved of due) {
        const query = saved.query ?? {};
        const filters: SearchFilters = {
          q: query.q, country: query.country?.toUpperCase(), city: query.city,
          remote: query.remote === true || query.remote === "true",
          employmentType: typeof query.employmentType === "string" ? query.employmentType.split(",") : undefined,
          experienceLevel: typeof query.experienceLevel === "string" ? query.experienceLevel.split(",") : undefined,
          minSalary: query.minSalary ? Number(query.minSalary) : undefined,
          currency: query.currency?.toUpperCase(), salaryPeriod: query.salaryPeriod,
          sort: "recent",
        };
        const { clause, params } = buildWhere(filters);
        const jobs = await db.query<any>(
          "SELECT d.payload FROM search.job_documents d " + clause + " ORDER BY d.posted_at DESC LIMIT 5", params,
        );
        const total = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM search.job_documents d " + clause, params);
        const count = total[0]?.n ?? 0;
        await db.transaction(async (tx) => {
          await tx.query("UPDATE search.saved_searches SET last_run_at = now(), last_match_count = $2, updated_at = now() WHERE id = $1", [saved.id, count]);
          if (count > 0) {
            await emitEvent(tx, SCHEMA, SCHEMA, {
              type: "job.alert.matched", aggregateType: "saved_search", aggregateId: saved.id,
              payload: {
                userId: saved.user_id, savedSearchId: saved.id, name: saved.name, count, query,
                jobs: jobs.map((row) => ({ id: row.payload.id, title: row.payload.title, company: row.payload.companyName })),
              },
            });
          }
        });
      }
    } catch (err) {
      log.error({ err }, "alert sweep failed");
    }
  }, 60_000);
  alertTimer.unref();

  service.app.log.info("search ready");
}

main().catch((err) => { log.error({ err }, "search failed to start"); process.exit(1); });
