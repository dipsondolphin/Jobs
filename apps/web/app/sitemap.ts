import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = "https://jobs.dexxabyte.com";
  const now = new Date();
  const pages = ["", "/jobs", "/companies", "/universities", "/students", "/pricing", "/status", "/login", "/register"];
  return pages.map((path) => ({
    url: base + path,
    lastModified: now,
    changeFrequency: path === "/jobs" ? "hourly" : "weekly",
    priority: path === "" ? 1 : path === "/jobs" ? 0.9 : 0.6,
  }));
}
