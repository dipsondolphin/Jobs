import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin, Clock, Wallet, BadgeCheck, Building2, CalendarDays, Users, Eye, Accessibility, Plane } from "lucide-react";
import { CompanyLogo } from "@/components/Logo";
import { Badge } from "@/components/ui/Badge";
import { ApplyPanel } from "@/components/jobs/ApplyPanel";
import { JobActions } from "@/components/jobs/JobActions";
import { CompareButton } from "@/components/jobs/CompareButton";
import { AskQuestion } from "@/components/jobs/AskQuestion";
import { JobCard } from "@/components/jobs/JobCard";
import { apiGet, apiGetSafe, apiPostSafe } from "@/lib/api";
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
    openGraph: { images: [{ url: "/api/og/job?id=" + id, width: 1200, height: 630 }], title: job.title, description: job.summary ?? undefined, type: "article" },
  };
}

export default async function JobDetailPage({ params }: PageProps) {
  const { id } = await params;
  const job = await loadJob(id);
  if (!job) notFound();

  const session = await getSession();
  if (session) await apiPostSafe("/candidates/me/activity", { type: "view", jobId: id }, { recorded: false }, { token: session.token });
  const [companyResult, related, myApplications, reviewsResult, vacancies, questionsResult] = await Promise.all([
    apiGetSafe<{ organisation: Organisation }>("/employers/" + job.organisationId, { organisation: null as unknown as Organisation }),
    apiGetSafe<SearchResponse>("/search/jobs?q=" + encodeURIComponent(job.title.split(" ").slice(0, 2).join(" ")) + "&limit=4", {
      jobs: [], facets: { employmentType: [], arrangement: [], experienceLevel: [], country: [], industry: [] }, total: 0, nextCursor: null,
    }),
    session ? apiGetSafe<{ applications: Array<{ job_id: string }> }>("/applications/me", { applications: [] }, { token: session.token }) : Promise.resolve({ applications: [] }),
    apiGetSafe<{ reviews: any[] }>("/employers/" + job.organisationId + "/reviews", { reviews: [] }),
    apiGetSafe<SearchResponse>("/search/jobs?company=" + encodeURIComponent(job.companyName) + "&limit=1", {
      jobs: [], facets: { employmentType: [], arrangement: [], experienceLevel: [], country: [], industry: [] }, total: 0, nextCursor: null,
    }),
    apiGetSafe<{ questions: any[] }>("/jobs/" + job.id + "/questions", { questions: [] }),
  ]);
  const company = companyResult.organisation;
  const alreadyApplied = myApplications.applications.some((application) => application.job_id === job.id);
  const salary = formatSalary(job.salaryMin, job.salaryMax, job.currency, job.salaryPeriod);
  const preferred = (job as any).preferredQualifications ?? [];
  const reference = "JOB-" + job.id.slice(-8).toUpperCase();
  const postedAt = job.postedAt ? new Date(job.postedAt) : null;
  const daysLeft = job.closesAt ? Math.ceil((new Date(job.closesAt).getTime() - Date.now()) / 86_400_000) : null;
  const ratingValues = (reviewsResult.reviews ?? []).map((review: any) => Number(review.overall_rating ?? review.overallRating ?? review.rating)).filter((value) => Number.isFinite(value) && value > 0);
  const rating = ratingValues.length ? Math.round((ratingValues.reduce((sum, value) => sum + value, 0) / ratingValues.length) * 10) / 10 : null;
  const period = (job.salaryPeriod ?? "year").toLowerCase();
  const toMonthly = (value: number | null | undefined) => value == null ? null : Math.round(period === "month" ? value : period === "day" ? value * 21 : period === "hour" ? value * 160 : value / 12);
  const toAnnual = (value: number | null | undefined) => value == null ? null : Math.round(period === "year" ? value : period === "month" ? value * 12 : period === "day" ? value * 250 : value * 1920);
  const monthlyMin = toMonthly(job.salaryMin); const monthlyMax = toMonthly(job.salaryMax);
  const annualMin = toAnnual(job.salaryMin); const annualMax = toAnnual(job.salaryMax);
  const candidateSkills = session ? (await apiGetSafe<{ skills: Array<{ skill: string }> }>("/candidates/me", { skills: [] }, { token: session.token })).skills.map((item) => item.skill.toLowerCase()) : [];
  const matchedSkills = candidateSkills.length ? job.skills.filter((skill) => candidateSkills.includes(skill.toLowerCase())) : [];
  const missingSkills = candidateSkills.length ? job.skills.filter((skill) => !candidateSkills.includes(skill.toLowerCase())) : [];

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
              <div className="flex flex-wrap gap-2"><JobActions jobId={job.id} /><CompareButton jobId={job.id} /></div>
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
      <section className="card mt-6 p-6">
        <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>Vacancy details</h2>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2" style={{ color: "var(--text-secondary)" }}>
          <div><dt className="text-xs" style={{ color: "var(--text-muted)" }}>Reference</dt><dd className="font-mono text-xs">{reference}</dd></div>
          <div><dt className="text-xs" style={{ color: "var(--text-muted)" }}>Work schedule</dt><dd className="capitalize">{job.employmentType.replace("_", " ")} · {job.arrangement}</dd></div>
          <div><dt className="text-xs" style={{ color: "var(--text-muted)" }}>Compensation</dt><dd>{salary ?? "Not disclosed"}{monthlyMin ? " · " + monthlyMin.toLocaleString() + (monthlyMax && monthlyMax !== monthlyMin ? "–" + monthlyMax.toLocaleString() : "") + " / month" : ""}{annualMin ? " · " + annualMin.toLocaleString() + (annualMax && annualMax !== annualMin ? "–" + annualMax.toLocaleString() : "") + " / year" : ""}</dd></div>
          <div><dt className="text-xs" style={{ color: "var(--text-muted)" }}>Posted / verified</dt><dd>{postedAt ? postedAt.toLocaleDateString("en-GB") : "Recently"}{daysLeft !== null ? " · closes in " + Math.max(0, daysLeft) + " day" + (daysLeft === 1 ? "" : "s") : ""}</dd></div>
          <div><dt className="text-xs" style={{ color: "var(--text-muted)" }}>Open vacancies</dt><dd>{vacancies.total} role{vacancies.total === 1 ? "" : "s"} at this employer</dd></div>
          <div><dt className="text-xs" style={{ color: "var(--text-muted)" }}>Location map</dt><dd><a className="link" target="_blank" rel="noreferrer" href={"https://www.openstreetmap.org/search?query=" + encodeURIComponent([job.locations[0]?.city, job.locations[0]?.country].filter(Boolean).join(", "))}>View on map</a></dd></div>
          <div><dt className="text-xs" style={{ color: "var(--text-muted)" }}>Company rating</dt><dd>{rating ? rating + " / 5 from " + ratingValues.length + " review" + (ratingValues.length === 1 ? "" : "s") : "No reviews yet"}</dd></div>
        </dl>
        {preferred.length > 0 ? (
          <div className="mt-4">
            <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Preferred qualifications</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm" style={{ color: "var(--text-secondary)" }}>{preferred.map((item: string) => <li key={item}>{item}</li>)}</ul>
          </div>
        ) : null}
        {candidateSkills.length > 0 && job.skills.length > 0 ? (
          <div className="mt-4 rounded-lg border p-3 text-sm" style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}>
            <p><strong style={{ color: "var(--text-primary)" }}>Skills match:</strong> {Math.round((matchedSkills.length / Math.max(1, job.skills.length)) * 100)}% ({matchedSkills.length} of {job.skills.length}) on your profile.</p>
            {missingSkills.length > 0 ? <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>Gaps: {missingSkills.join(", ")}</p> : <p className="mt-1 text-xs" style={{ color: "var(--color-success)" }}>No skill gaps detected.</p>}
          </div>
        ) : null}
      <section className="card mt-6 p-6">
        <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>Questions & answers</h2>
        {questionsResult.questions.length === 0 ? <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>No answered questions yet. Be the first to ask.</p> : (
          <dl className="mt-3 space-y-3">
            {questionsResult.questions.map((item: any) => (
              <div key={item.id}>
                <dt className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>{item.question}</dt>
                <dd className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>{item.answer}</dd>
              </div>
            ))}
          </dl>
        )}
        <AskQuestion jobId={job.id} />
      </section>
      {job.locations[0] ? (
        <section className="card mt-6 overflow-hidden">
          <iframe title="Vacancy location map" src={"https://maps.google.com/maps?q=" + encodeURIComponent([job.locations[0].city, job.locations[0].country].filter(Boolean).join(", ")) + "&z=11&output=embed"} className="h-64 w-full border-0" loading="lazy" />
        </section>
      ) : null}
      </section>
    </div>
  );
}
