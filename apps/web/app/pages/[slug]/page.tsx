import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { pageMetadata } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";

export const revalidate = 60;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const data = await apiGetSafe<{ post: any }>("/content/posts/" + slug, { post: null });
  return pageMetadata({ title: data.post?.seo_title ?? data.post?.title ?? "Page", description: data.post?.seo_description ?? data.post?.excerpt ?? "Dexxa Jobs OS information page.", path: "/pages/" + slug });
}

export default async function CmsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await apiGetSafe<{ post: any }>("/content/posts/" + slug, { post: null });
  if (!data.post) notFound();
  return (
    <article className="container-page max-w-3xl py-10">
      <JsonLd data={{ "@context": "https://schema.org", "@type": "WebPage", name: data.post.title, url: "https://jobs.dexxabyte.com/pages/" + slug }} />
      <h1 className="text-2xl font-bold" style={{ color: "var(--text-primary)" }}>{data.post.title}</h1>
      <div className="mt-4 whitespace-pre-line text-sm leading-6" style={{ color: "var(--text-secondary)" }}>{data.post.body}</div>
    </article>
  );
}
