import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin, Clock, Wallet, BadgeCheck, Building2, CalendarDays, Users, Eye, Accessibility, Plane } from "lucide-react";
import { CompanyLogo } from "@/components/Logo";
import { Badge } from "@/components/ui/Badge";
import { ApplyPanel } from "@/components/jobs/ApplyPanel";
import { JobCard } from "@/components/jobs/JobCard";
import { apiGet, apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { formatSalary, formatDate, timeAgo, titleCase } from "@/lib/format";
import type { JobDetailData, Organisation, SearchResponse } from "@/lib/types";

export const revalidate = 60;

interface PageProps { params: Promise<{ id: string }> }

async function loadJob(id: string): Promise<JobDetailData | null> {
  try {
    const data = await apiGet<{ job: JobDetailData }>("/jobs/" + id);
    return data.job;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const job = await loadJob(id);
  if (!job) return { title: "Job not found" };
  return {
    title: job.title + " at " + job.companyName,
    description: job.summary ?? job.description.slice(0, 155),
    alternates: { canonical: "/jobs/" + job.id },
    openGraph: { title: job.title, description: job.summary ?? undefined, type: "article" },
  };
}

export default async function JobDetailPage({ params }: PageProps) {
  const { id } = await params;
  const job = await loadJob(id);
  if (!job) notFound();

  const session = await getSession();
  const [companyResult, related, myApplications] = await Promise.all([
    apiGetSafe<{ organisation: Organisation }>("/employers/" + job.organisationId, { organisation: null as unknown as Organisation }),
    apiGetSafe<SearchResponse>("/search/jobs?q=" + encodeURIComponent(job.title.split(" ").slice(0, 2).join(" ")) + "&limit=4", {
      jobs: [], facets: { employmentType: [], arrangement: [], experienceLevel: [], country: [], industry: [] }, total: 0, nextCursor: null,
    }),
    session ? apiGetSafe<{ applications: Array<{ job_id: string }> }>("/applications/me", { applications: [] }, { token: session.token }) : Promise.resolve({ applications: [] }),
  ]);
  const company = companyResult.organisation;
  const alreadyApplied = myApplications.applications.some((application) => application.job_id === job.id);
  const salary = formatSalary(job.salaryMin, job.salaryMax, job.currency, job.salaryPeriod);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: job.title,
    description: job.description,
    datePosted: job.postedAt,
    validThrough: job.closesAt ?? undefined,
    employmentType: job.employmentType.toUpperCase(),
    hiringOrganization: { "@type": "Organization", name: job.companyName, ...(job.companyLogoUrl ? { logo: job.companyLogoUrl } : {}) },
    jobLocation: job.locations.map((location) => ({
      "@type": "Place",
      address: { "@type": "PostalAddress", addressCountry: location.country, addressLocality: location.city ?? undefined },
    })),
    ...(job.isRemote ? { jobLocationType: "TELECOMMUTE" } : {}),
    ...(salary ? { baseSalary: { "@type": "MonetaryAmount", currency: job.currency, value: { "@type": "QuantitativeValue", minValue: job.salaryMin, maxValue: job.salaryMax, unitText: (job.salaryPeriod ?? "YEAR").toUpperCase() } } } : {}),
  };

  return (
    <div className="container-page py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: "/" },
        { "@type": "ListItem", position: 2, name: "Jobs", item: "/jobs" },
        { "@type": "ListItem", position: 3, name: job.title, item: "/jobs/" + job.id },
      ] }) }} />

      <nav aria-label="Breadcrumb" className="mb-4 text-xs" style={{ color: "var(--text-muted)" }}>
        <Link href="/" className="hover:underline">Home</Link> <span aria-hidden>/</span> <Link href="/jobs" className="hover:underline">Jobs</Link>{" "}
        <span aria-hidden>/</span> <span>{job.title}</span>
      </nav>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <header className="card p-6">
            <div className="flex items-start gap-4">
              <CompanyLogo name={job.companyName} logoUrl={job.companyLogoUrl} size={56} />
              <div className="min-w-0 flex-1">
                <h1 className="text-2xl font-bold leading-tight tracking-tight" style={{ color: "var(--text-primary)" }}>{job.title}</h1>
                <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm" style={{ color: "var(--text-secondary)" }}>
                  {job.companyName}
                  {job.companyVerified ? <BadgeCheck size={15} aria-label="Verified employer" style={{ color: "var(--brand-primary)" }} /> : null}
                  <span style={{ color: "var(--text-muted)" }}>·</span>
                  <span>{job.isRemote ? "Remote" : [job.city, job.country].filter(Boolean).join(", ")}</span>
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Badge tone="brand">{titleCase(job.employmentType)}</Badge>
                  <Badge>{titleCase(job.arrangement)}</Badge>
                  <Badge>{titleCase(job.experienceLevel)}</Badge>
                  {job.isGraduateFriendly ? <Badge tone="success">Graduate friendly</Badge> : null}
                  {job.accessibilityFriendly ? <Badge><Accessibility size={12} /> Accessible</Badge> : null}
                </div>
              </div>
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-3 border-t pt-4 text-xs md:grid-cols-4" style={{ borderColor: "var(--border)" }}>
              <div><dt className="font-medium" style={{ color: "var(--text-muted)" }}>Posted</dt><dd className="mt-0.5" style={{ color: "var(--text-secondary)" }}>{timeAgo(job.postedAt)}</dd></div>
              <div><dt className="font-medium" style={{ color: "var(--text-muted)" }}>Closes</dt><dd className="mt-0.5" style={{ color: "var(--text-secondary)" }}>{job.closesAt ? formatDate(job.closesAt) : "Open until filled"}</dd></div>
              <div><dt className="font-medium" style={{ color: "var(--text-muted)" }}>Applicants</dt><dd className="mt-0.5" style={{ color: "var(--text-secondary)" }}>{job.applicationCount}</dd></div>
              <div><dt className="font-medium" style={{ color: "var(--text-muted)" }}>Views</dt><dd className="mt-0.5" style={{ color: "var(--text-secondary)" }}>{job.viewCount}</dd></div>
            </dl>
          </header>

          <section className="card p-6 prose-dexxa">
            <h2 className="!mt-0">About the role</h2>
            {job.description.split(/\n{2,}/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
          </section>

          {job.responsibilities.length > 0 ? (
            <section className="card p-6 prose-dexxa">
              <h2 className="!mt-0">Responsibilities</h2>
              <ul>{job.responsibilities.map((item, index) => <li key={index}>{item}</li>)}</ul>
            </section>
          ) : null}

          {job.requirements.length > 0 ? (
            <section className="card p-6 prose-dexxa">
              <h2 className="!mt-0">Requirements</h2>
              <ul>{job.requirements.map((item, index) => <li key={index}>{item}</li>)}</ul>
            </section>
          ) : null}

          <section className="card p-6">
            <h2 className="text-lg font-semibold" style={{ color: "var(--text-primary)" }}>Skills</h2>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {job.skills.map((skill) => <Badge key={skill}>{skill}</Badge>)}
            </div>
            <h2 className="mt-6 text-lg font-semibold" style={{ color: "var(--text-primary)" }}>Benefits</h2>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {job.benefits.length ? job.benefits.map((benefit) => <Badge key={benefit} tone="success">{titleCase(benefit)}</Badge>) : <p className="text-sm" style={{ color: "var(--text-muted)" }}>No benefits listed.</p>}
            </div>
          </section>

          {company ? (
            <section className="card p-6">
              <h2 className="text-lg font-semibold" style={{ color: "var(--text-primary)" }}>About {company.name}</h2>
              <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>{company.description ?? "This employer has not published a company description yet."}</p>
              <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs" style={{ color: "var(--text-muted)" }}>
                <div className="flex items-center gap-1"><Building2 size={13} />{titleCase(company.type)}</div>
                {company.industry ? <div className="flex items-center gap-1"><CalendarDays size={13} />{titleCase(company.industry)}</div> : null}
                <div className="flex items-center gap-1"><Users size={13} />{company.open_jobs} open roles</div>
                <div className="flex items-center gap-1"><MapPin size={13} />{[company.city, company.country].filter(Boolean).join(", ")}</div>
              </dl>
              <Link href={"/companies/" + company.slug} className="link mt-3 inline-block text-sm">View company profile</Link>
            </section>
          ) : null}
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="card p-5">
            {salary ? (
              <p className="flex items-center gap-2 text-lg font-semibold" style={{ color: "var(--text-primary)" }}><Wallet size={17} style={{ color: "var(--brand-primary)" }} />{salary}</p>
            ) : (
              <p className="text-sm" style={{ color: "var(--text-muted)" }}>Salary not disclosed</p>
            )}
            <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>{job.salaryVisible ? "Estimated pay from the employer's published range." : "Salary hidden by employer."}</p>
            {job.visaSponsorship ? <p className="mt-2 flex items-center gap-1.5 text-xs" style={{ color: "var(--text-secondary)" }}><Plane size={13} />Visa sponsorship available</p> : null}
            {job.relocationSupport ? <p className="mt-1 text-xs" style={{ color: "var(--text-secondary)" }}>Relocation support available</p> : null}

            <div className="mt-4">
              <ApplyPanel jobId={job.id} applicationMode={job.applicationMode} externalUrl={null} signedIn={Boolean(session)} alreadyApplied={alreadyApplied} screeningQuestions={job.screeningQuestions ?? []} />
            </div>

            <div className="mt-4 border-t pt-4 text-xs" style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}>
              <p className="flex items-center gap-1.5"><Clock size={12} /> Apply early: employers review applications continuously.</p>
              <p className="mt-2 flex items-center gap-1.5"><Eye size={12} /> Dexxa never asks candidates to pay to apply.</p>
            </div>
          </div>

          {related.jobs.filter((item) => item.id !== job.id).length > 0 ? (
            <div className="mt-4 space-y-3">
              <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Similar roles</h2>
              {related.jobs.filter((item) => item.id !== job.id).slice(0, 3).map((item) => <JobCard key={item.id} job={item} compact />)}
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
