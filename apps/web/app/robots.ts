import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: ["/dashboard", "/employer", "/profile", "/api/", "/design-system"] },
    ],
    sitemap: "https://jobs.dexxabyte.com/sitemap.xml",
    host: "https://jobs.dexxabyte.com",
  };
}
