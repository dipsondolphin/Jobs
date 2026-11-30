import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { pageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const data = await apiGetSafe<{ organisation: any }>("/employers/slug/" + slug, { organisation: null });
  return pageMetadata({ title: data.organisation ? "Careers at " + data.organisation.name : "Careers", description: "Open roles, culture and benefits at " + (data.organisation?.name ?? "this employer") + ".", path: "/careers/" + slug, image: "/api/og/company/" + slug });
}

export default async function CareerSitePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await apiGetSafe<{ organisation: any }>("/employers/slug/" + slug, { organisation: null });
  const org = data.organisation;
  if (!org) notFound();
  const jobs = await apiGetSafe<{ jobs: any[] }>("/search/jobs?company=" + encodeURIComponent(org.name) + "&limit=20", { jobs: [] });
  return (
    <div>
      {org.cover_image_url ? <img src={org.cover_image_url} alt="" className="h-56 w-full object-cover" /> : <div className="h-24 w-full" style={{ background: "var(--surface-secondary)" }} />}
      <div className="container-page max-w-4xl py-8">
        <div className="flex items-center gap-3">
          {org.logo_url ? <img src={org.logo_url} alt="" className="h-14 w-14 rounded-lg" /> : null}
          <div><h1 className="text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Careers at {org.name}</h1><p className="text-sm" style={{ color: "var(--text-muted)" }}>{org.industry ?? ""} {org.city ? "· " + org.city : ""}</p></div>
        </div>
        {org.history ? <p className="mt-5 whitespace-pre-line text-sm" style={{ color: "var(--text-secondary)" }}>{org.history}</p> : null}
        <h2 className="mt-6 text-lg font-semibold" style={{ color: "var(--text-primary)" }}>Open roles</h2>
        <div className="mt-3 space-y-2">
          {jobs.jobs.map((job) => <Link key={job.id} href={"/jobs/" + job.id} className="card block p-4"><p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{job.title}</p><p className="text-xs" style={{ color: "var(--text-muted)" }}>{job.location?.city ?? org.city ?? "Remote"}</p></Link>)}
          {jobs.jobs.length === 0 ? <p className="text-sm" style={{ color: "var(--text-muted)" }}>No open roles right now.</p> : null}
        </div>
      </div>
    </div>
  );
}
