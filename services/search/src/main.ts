import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  createDatabase, createService, createTokenVerifier, authHelpers, envInt, loadDotEnv,
  optionalEnv, registerInbox, runMigrations, sharedTablesSQL, startOutboxPublisher,
  createLogger, decodeCursor, encodeCursor,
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
  graduateFriendly?: boolean;
  industry?: string;
  postedWithinHours?: number;
  sort?: "relevance" | "recent" | "salary";
}

function buildWhere(f: SearchFilters): { clause: string; params: unknown[] } {
  const params: unknown[] = [];
  const parts: string[] = [];
  const add = (sql: string, value: unknown) => { params.push(value); parts.push(sql.replace("$?", "$" + params.length)); };

  if (f.q) add("d.search_vector @@ websearch_to_tsquery('simple', $?)", f.q);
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
  if (f.graduateFriendly) parts.push("d.is_graduate_friendly = true");
  if (f.postedWithinHours) add("d.posted_at > now() - ($? || ' hours')::interval", String(f.postedWithinHours));
  parts.push("(d.closes_at IS NULL OR d.closes_at > now())");

  return { clause: "WHERE " + parts.join(" AND "), params };
}

async function main() {
  const db = await createDatabase({ service: SCHEMA, dataDir: path.resolve("var/data/search") });
  await runMigrations(db, migrationsDir, SCHEMA);
  await db.exec(sharedTablesSQL(SCHEMA));

  const issuer = optionalEnv("JWT_ISSUER") ?? "http://127.0.0.1:4001";
  const identityUrl = optionalEnv("IDENTITY_URL") ?? "http://127.0.0.1:4001";
  const internalSecret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
  const busUrl = optionalEnv("BUS_URL") ?? "http://127.0.0.1:4011";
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
      authHelpers(verifier);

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
            sort: (q.sort as SearchFilters["sort"]) ?? "relevance",
          };
          const limit = Math.min(Number(q.limit) || 20, 50);
          const cursor = decodeCursor<{ offset: number }>(q.cursor);
          const offset = cursor?.offset ?? 0;
          const { clause, params } = buildWhere(filters);

          const orderBy =
            filters.sort === "recent" ? "d.posted_at DESC"
            : filters.sort === "salary" ? "COALESCE(d.salary_max, d.salary_min) DESC NULLS LAST, d.posted_at DESC"
            : filters.q
              ? "ts_rank_cd(d.search_vector, websearch_to_tsquery('simple', $1)) DESC, d.company_verified DESC, d.posted_at DESC"
              : "d.company_verified DESC, d.posted_at DESC";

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

          if (filters.q) {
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

  service.app.log.info("search ready");
}

main().catch((err) => { log.error({ err }, "search failed to start"); process.exit(1); });
