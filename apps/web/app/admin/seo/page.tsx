import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Content & SEO operations", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AdminSeoPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/admin/seo");
  const token = session.token;
  const base = process.env.WEB_URL ?? "http://127.0.0.1:3000";
  const [analytics, posts, sitemap, robots, og] = await Promise.all([
    apiGetSafe<any>("/admin/content/analytics", { total: 0, published: 0, scheduled: 0, drafts: 0, pending_approval: 0 }, { token }),
    apiGetSafe<any>("/admin/content/posts", { posts: [] }, { token }),
    fetch(base + "/sitemap.xml", { cache: "no-store" }).then(async (res) => ({ ok: res.ok, text: await res.text() })).catch(() => ({ ok: false, text: "" })),
    fetch(base + "/robots.txt", { cache: "no-store" }).then((res) => res.ok).catch(() => false),
    fetch(base + "/api/og/default", { cache: "no-store" }).then((res) => res.ok).catch(() => false),
  ]);
  const sitemapUrls = (sitemap.text.match(/<loc>/g) ?? []).length;
  return (
    <div className="container-page max-w-5xl py-8">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><p className="eyebrow">Content & SEO</p><h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Organic surface operations</h1><p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Publishing state, sitemap coverage and social/SEO health.</p></div>
        <div className="flex gap-2"><Link href="/admin/content" className="btn btn-secondary">Content</Link><Link href="/journal" className="btn btn-secondary">Journal</Link></div>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-6">
        {[["Posts", analytics.total], ["Published", analytics.published], ["Scheduled", analytics.scheduled], ["Drafts", analytics.drafts], ["Pending approval", analytics.pending_approval], ["Sitemap URLs", sitemapUrls]].map(([label, value]) => <div key={String(label)} className="card p-4"><p className="text-xs uppercase" style={{ color: "var(--text-muted)" }}>{label}</p><p className="mt-1 text-xl font-semibold" style={{ color: "var(--text-primary)" }}>{value}</p></div>)}
      </div>

      <section className="card mt-5 p-5">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Health checks</h2>
        <ul className="mt-2 grid gap-2 text-sm sm:grid-cols-3" style={{ color: "var(--text-secondary)" }}>
          <li>Sitemap: <strong>{sitemap.ok ? "200" : "failed"}</strong> ({sitemapUrls} URLs)</li>
          <li>robots.txt: <strong>{robots ? "200" : "failed"}</strong></li>
          <li>Default OG image: <strong>{og ? "200" : "failed"}</strong></li>
        </ul>
        <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>Run <code>node scripts/seo.mjs</code> for the full metadata/structured-data gate.</p>
      </section>

      <section className="card mt-5 overflow-hidden">
        <div className="border-b px-5 py-3" style={{ borderColor: "var(--border)" }}><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Posts</h2></div>
        <table className="table-base"><thead><tr><th>Title</th><th>Status</th><th>Approval</th><th>Published</th><th /></tr></thead><tbody>{posts.posts.slice(0, 15).map((post: any) => <tr key={post.id}><td style={{ color: "var(--text-primary)" }}>{post.title}</td><td>{post.status}</td><td>{post.approval_status ?? "—"}</td><td>{post.published_at ? new Date(post.published_at).toLocaleDateString("en-GB") : "—"}</td><td className="text-right"><Link href={"/journal/" + post.slug} className="link text-xs">View</Link></td></tr>)}</tbody></table>
      </section>
    </div>
  );
}
