import type { MetadataRoute } from "next";

const INFO_PAGES = ["about","careers","graduates","internships","remote","freelance","employers","recruiters","partners","developers","help","trust","cookies","accessibility","terms","privacy","contact","press","blog","newsletter"];
const BASE = process.env.PUBLIC_WEB_URL ?? "https://jobs.dexxabyte.com";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const countries = ["ng", "gh", "ke", "za", "gb", "us"].map((code) => "/country/" + code);
  const blogPosts = ["salary-transparency-2026", "verified-hiring-nigeria", "career-passport-graduates"].map((slug) => "/blog/" + slug);
  const staticPages = ["", "/jobs", "/jobs/map", "/companies", "/universities", "/salaries", "/students", "/referrals", "/pricing", "/status", "/design-system", "/login", "/register", ...INFO_PAGES.map((slug) => "/" + slug), ...countries, ...blogPosts];
  const entries: MetadataRoute.Sitemap = staticPages.map((path) => ({
    url: BASE + path,
    lastModified: now,
    changeFrequency: path === "/jobs" ? "hourly" : "weekly",
    priority: path === "" ? 1 : path === "/jobs" ? 0.9 : path === "/companies" || path === "/universities" ? 0.7 : 0.5,
  }));

  try {
    const gateway = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
    const res = await fetch(gateway + "/api/v1/search/jobs?limit=500&sort=recent", { next: { revalidate: 3600 } });
    if (res.ok) {
      const data = await res.json() as { jobs?: Array<{ id: string; postedAt?: string }> };
      for (const job of data.jobs ?? []) {
        entries.push({ url: BASE + "/jobs/" + job.id, lastModified: job.postedAt ? new Date(job.postedAt) : now, changeFrequency: "daily", priority: 0.8 });
      }
    }
  } catch { /* keep static sitemap when the gateway is unavailable */ }

  return entries;
}
