import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { pageMetadata, articleJsonLd } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";

export const revalidate = 60;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const data = await apiGetSafe<{ post: any }>("/content/posts/" + slug, { post: null });
  return pageMetadata({ title: data.post?.seo_title ?? data.post?.title ?? "Journal post", description: data.post?.seo_description ?? data.post?.excerpt ?? "Dexxa journal article.", path: "/journal/" + slug, type: "article" });
}

export default async function JournalPost({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await apiGetSafe<{ post: any }>("/content/posts/" + slug, { post: null });
  if (!data.post) notFound();
  return (
    <article className="container-page max-w-3xl py-10">
      <JsonLd data={articleJsonLd({ title: data.post.title, description: data.post.excerpt ?? data.post.seo_description ?? data.post.title, path: "/journal/" + slug, published: data.post.published_at, author: data.post.author ?? "Dexxa editorial" })} />
      <p className="eyebrow">{data.post.category ?? "Journal"}</p>
      <h1 className="mt-1 text-3xl font-bold" style={{ color: "var(--text-primary)" }}>{data.post.title}</h1>
      <div className="mt-4 whitespace-pre-line text-sm leading-6" style={{ color: "var(--text-secondary)" }}>{data.post.body}</div>
    </article>
  );
}
