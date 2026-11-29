import { notFound } from "next/navigation";
import Link from "next/link";
import { apiGetSafe } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function EmbedCompanyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await apiGetSafe<{ organisation: any }>("/employers/slug/" + slug, { organisation: null });
  const org = data.organisation;
  if (!org) notFound();
  const jobs = await apiGetSafe<{ jobs: any[] }>("/search/jobs?company=" + encodeURIComponent(org.name) + "&limit=5", { jobs: [] });
  return (
    <div className="p-4" style={{ background: "var(--surface)" }}>
      <Link href={"/companies/" + org.slug} target="_blank" className="flex items-center gap-2">
        {org.logo_url ? <img src={org.logo_url} alt="" className="h-8 w-8 rounded" /> : null}
        <span className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{org.name}</span>
      </Link>
      <ul className="mt-3 space-y-1">
        {jobs.jobs.slice(0, 5).map((job) => <li key={job.id}><Link href={"/jobs/" + job.id} target="_blank" className="link text-xs">{job.title}</Link></li>)}
        {jobs.jobs.length === 0 ? <li className="text-xs" style={{ color: "var(--text-muted)" }}>No open roles.</li> : null}
      </ul>
      <Link href={"/companies/" + org.slug} target="_blank" className="btn btn-secondary btn-sm mt-3">View company</Link>
    </div>
  );
}
