import type { MetadataRoute } from "next";

const BASE = (process.env.PUBLIC_WEB_URL ?? "https://jobs.dexxabyte.com").replace(/\/$/, "");
const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";

const INFO_PAGES = ["about","careers","graduates","internships","remote","freelance","employers","recruiters","partners","developers","help","trust","cookies","accessibility","terms","privacy","contact","press","blog","newsletter"];
const COUNTRIES = ["ng","gh","ke","za","gb","us"];
function slugify(value: string): string { return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }

export const revalidate = 3600;

async function getJson(pathname: string): Promise<any> {
  try {
    const res = await fetch(GATEWAY + pathname, { next: { revalidate: 3600 } });
    return res.ok ? await res.json() : null;
  } catch { return null; }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const entries: MetadataRoute.Sitemap = [];
  const add = (pathname: string, priority = 0.5, changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] = "weekly", lastModified = now) => {
    entries.push({ url: BASE + pathname, lastModified, changeFrequency, priority });
  };

  const staticPages = ["", "/jobs", "/jobs/map", "/companies", "/universities", "/salaries", "/students", "/events", "/journal", "/help", "/referrals", "/pricing", "/status", ...INFO_PAGES.map((slug) => "/" + slug), ...COUNTRIES.map((code) => "/country/" + code)];
  for (const pathname of staticPages) add(pathname, pathname === "" ? 1 : pathname === "/jobs" ? 0.9 : 0.7, pathname === "/jobs" ? "hourly" : "weekly");
  for (const slug of ["salary-transparency-2026", "verified-hiring-nigeria", "career-passport-graduates"]) add("/blog/" + slug, 0.6);

  for (const code of COUNTRIES) {
    const titles = await getJson("/api/v1/salaries/titles?country=" + code.toUpperCase());
    const seen = new Set<string>();
    for (const entry of titles?.titles ?? []) {
      const title = String(entry.title ?? "");
      if ((entry.submissions ?? 0) < 5 || !/^[A-Za-z][A-Za-z0-9 &/+.-]{2,60}$/.test(title) || /\d/.test(title) || /audit|test|benchmark|sample/i.test(title)) continue;
      const slug = slugify(title);
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);
      add("/salaries/" + code + "/" + slug, 0.6);
      if (seen.size >= 10) break;
    }
  }

  const [jobs, companies, universities, events, posts] = await Promise.all([
    getJson("/api/v1/search/jobs?limit=500&sort=recent"),
    getJson("/api/v1/employers?limit=500"),
    getJson("/api/v1/universities?limit=500"),
    getJson("/api/v1/events"),
    getJson("/api/v1/content/posts"),
  ]);

  for (const job of jobs?.jobs ?? []) add("/jobs/" + job.id, 0.8, "daily", job.postedAt ? new Date(job.postedAt) : now);
  for (const org of companies?.organisations ?? []) if (org.slug) add("/companies/" + org.slug, 0.7);
  for (const org of companies?.organisations ?? []) if (org.slug) add("/careers/" + org.slug, 0.6);
  for (const uni of universities?.universities ?? universities?.institutions ?? []) if (uni.slug) add("/universities/" + uni.slug, 0.7);
  for (const event of events?.events ?? []) if (event.slug) add("/events/" + event.slug, 0.6);
  for (const post of posts?.posts ?? []) if (post.slug) add("/journal/" + post.slug, 0.6, "weekly", post.published_at ? new Date(post.published_at) : now);

  return entries;
}
