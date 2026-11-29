import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { ContentComposer } from "@/components/admin/ContentComposer";

export const metadata: Metadata = { title: "Content", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AdminContentPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/admin/content");
  const data = await apiGetSafe<{ posts: any[] }>("/admin/content/posts", { posts: [] }, { token: session.token });
  return (
    <div className="container-page max-w-3xl py-8">
      <p className="eyebrow">Admin</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Content</h1>
      <ContentComposer />
      <section className="card mt-5 p-5">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Posts</h2>
        <ul className="mt-2 space-y-1 text-sm" style={{ color: "var(--text-secondary)" }}>{data.posts.map((post) => <li key={post.id}>{post.title} · {post.status}</li>)}</ul>
      </section>
    </div>
  );
}
