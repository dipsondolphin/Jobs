import type { Metadata } from "next";

export const SITE_URL = process.env.PUBLIC_WEB_URL ?? "https://jobs.dexxabyte.com";
export const SITE_NAME = "Dexxa Jobs OS";

export function absolute(pathname: string): string {
  return SITE_URL.replace(/\/$/, "") + (pathname.startsWith("/") ? pathname : "/" + pathname);
}

export function pageMetadata(input: { title: string; description: string; path: string; image?: string; type?: "website" | "article"; noindex?: boolean }): Metadata {
  const image = input.image ?? absolute("/api/og/default");
  return {
    title: input.title,
    description: input.description,
    alternates: { canonical: input.path },
    robots: input.noindex ? { index: false, follow: false } : { index: true, follow: true },
    openGraph: { type: input.type ?? "website", siteName: SITE_NAME, title: input.title, description: input.description, url: input.path, images: [{ url: image, width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", title: input.title, description: input.description, images: [image] },
  };
}

export function breadcrumbJsonLd(items: Array<{ name: string; path: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({ "@type": "ListItem", position: index + 1, name: item.name, item: absolute(item.path) })),
  };
}

export function articleJsonLd(input: { title: string; description: string; path: string; published?: string; author?: string; image?: string }) {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: input.title,
    description: input.description,
    datePublished: input.published,
    dateModified: input.published,
    author: { "@type": "Person", name: input.author ?? "Dexxa editorial" },
    publisher: { "@type": "Organization", name: SITE_NAME, logo: { "@type": "ImageObject", url: absolute("/icons/icon-512.png") } },
    mainEntityOfPage: absolute(input.path),
    image: [input.image ?? absolute("/api/og/default")],
  };
}
