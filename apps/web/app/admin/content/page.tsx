import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { ContentComposer } from "@/components/admin/ContentComposer";
import { ContentApprovalList } from "@/components/admin/ContentApprovalList";
import { MediaLibrary } from "@/components/admin/MediaLibrary";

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
<ContentApprovalList posts={data.posts} />
      <MediaLibrary />
    </div>
  );
}
