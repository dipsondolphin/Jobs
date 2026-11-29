import type { Metadata } from "next";
import Link from "next/link";
import { apiGetSafe } from "@/lib/api";

export const metadata: Metadata = { title: "Journal" };
export const revalidate = 60;

export default async function JournalPage() {
  const data = await apiGetSafe<{ posts: any[] }>("/content/posts", { posts: [] });
  return (
    <div className="container-page max-w-3xl py-10">
      <p className="eyebrow">CMS</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Journal</h1>
      <div className="mt-5 space-y-3">
        {data.posts.map((post) => <Link key={post.slug} href={"/journal/" + post.slug} className="card block p-5"><h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>{post.title}</h2>{post.excerpt ? <p className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>{post.excerpt}</p> : null}</Link>)}
        {data.posts.length === 0 ? <p className="card p-5 text-sm" style={{ color: "var(--text-muted)" }}>No posts published.</p> : null}
      </div>
    </div>
  );
}
