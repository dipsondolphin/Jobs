import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck, Globe, MapPin, Users } from "lucide-react";
import { CompanyLogo } from "@/components/Logo";
import { JobCard } from "@/components/jobs/JobCard";
import { apiGetSafe } from "@/lib/api";
import { titleCase } from "@/lib/format";
import type { JobCardData, Organisation } from "@/lib/types";

export const revalidate = 60;

interface PageProps { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const data = await apiGetSafe<{ organisation: Organisation | null }>("/employers/slug/" + slug, { organisation: null });
  return { title: data.organisation ? data.organisation.name : "Company" };
}

export default async function CompanyPage({ params }: PageProps) {
  const { slug } = await params;
  const data = await apiGetSafe<{ organisation: Organisation | null }>("/employers/slug/" + slug, { organisation: null });
  const org = data.organisation;
  if (!org) notFound();

  const jobs = await apiGetSafe<{ jobs: JobCardData[] }>("/organisations/" + org.id + "/jobs", { jobs: [] });

  return (
    <div className="container-page py-8">
      <nav aria-label="Breadcrumb" className="mb-4 text-xs" style={{ color: "var(--text-muted)" }}>
        <Link href="/" className="hover:underline">Home</Link> / <Link href="/companies" className="hover:underline">Companies</Link> / <span>{org.name}</span>
      </nav>

      <header className="card overflow-hidden">
        <div className="h-24" style={{ background: "linear-gradient(120deg, #312e81, #7c3aed)" }} />
        <div className="p-6">
          <div className="-mt-12 flex flex-wrap items-end gap-4">
            <div className="rounded-xl border bg-white p-1" style={{ borderColor: "var(--border)" }}>
              <CompanyLogo name={org.name} logoUrl={org.logo_url} size={64} />
            </div>
            <div className="flex-1">
              <h1 className="flex items-center gap-2 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>
                {org.name}
                {org.verification_status === "verified" ? <BadgeCheck size={20} style={{ color: "var(--brand-primary)" }} aria-label="Verified employer" /> : null}
              </h1>
              <p className="text-sm" style={{ color: "var(--text-muted)" }}>{titleCase(org.type)} · {org.industry ? titleCase(org.industry) : "Industry not set"}</p>
            </div>
            <div className="flex gap-2">
              <span className="badge badge-brand">{org.open_jobs} open roles</span>
              {org.verification_status === "verified" ? <span className="badge badge-success">Verified</span> : <span className="badge">Unverified</span>}
            </div>
          </div>

          <p className="mt-5 max-w-3xl text-sm" style={{ color: "var(--text-secondary)" }}>{org.description ?? "This employer has not published a description yet."}</p>

          <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-2 text-xs" style={{ color: "var(--text-muted)" }}>
            <div className="flex items-center gap-1.5"><MapPin size={13} />{[org.city, org.country].filter(Boolean).join(", ")}</div>
            {org.size_band ? <div className="flex items-center gap-1.5"><Users size={13} />{org.size_band} employees</div> : null}
            {org.website ? <a className="flex items-center gap-1.5 link" href={org.website} rel="nofollow noopener noreferrer" target="_blank"><Globe size={13} />Website</a> : null}
          </dl>
        </div>
      </header>

      <section className="mt-8">
        <h2 className="section-title">Open vacancies</h2>
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          {jobs.jobs.length === 0 ? <p className="text-sm" style={{ color: "var(--text-muted)" }}>No published vacancies right now.</p> : jobs.jobs.map((job) => <JobCard key={job.id} job={job} />)}
        </div>
      </section>
    </div>
  );
}
