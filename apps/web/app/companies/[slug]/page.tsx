import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck, Globe, MapPin, Users } from "lucide-react";
import { CompanyLogo } from "@/components/Logo";
import { JobCard } from "@/components/jobs/JobCard";
import { apiGetSafe } from "@/lib/api";
import { titleCase } from "@/lib/format";
import type { JobCardData, Organisation } from "@/lib/types";
import { breadcrumbJsonLd } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";
import { ReviewActions } from "@/components/company/ReviewActions";
import { ProfileViewTracker } from "@/components/company/ProfileViewTracker";
import { ReviewForm } from "@/components/company/ReviewForm";

export const revalidate = 60;

interface PageProps { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const data = await apiGetSafe<{ organisation: Organisation | null }>("/employers/slug/" + slug, { organisation: null });
  const org = data.organisation;
  return {
    title: org ? org.name + " careers and reviews" : "Company",
    description: org ? (org.description ?? "Explore careers, reviews and salaries at " + org.name + ".") : undefined,
    alternates: { canonical: "/companies/" + slug },
    openGraph: { title: org ? org.name : "Company", description: org?.description ?? undefined, url: "/companies/" + slug, images: [{ url: "/api/og/company/" + slug, width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", images: ["/api/og/company/" + slug] },
  };
}

export default async function CompanyPage({ params }: PageProps) {
  const { slug } = await params;
  const data = await apiGetSafe<{ organisation: Organisation | null }>("/employers/slug/" + slug, { organisation: null });
  const org = data.organisation;
  if (!org) notFound();
  const branding = org as any;

  const [reviews, reviewStats] = await Promise.all([
    apiGetSafe<{ reviews: any[] }>("/employers/" + org.id + "/reviews", { reviews: [] }),
    apiGetSafe<any>("/employers/" + org.id + "/reviews/analytics", { suppressed: true }),
  ]);
  const jobs = await apiGetSafe<{ jobs: JobCardData[] }>("/organisations/" + org.id + "/jobs", { jobs: [] });

  return (
    <div className="container-page py-8">
      <JsonLd data={{ "@context": "https://schema.org", "@type": "Organization", name: org.name, url: "https://jobs.dexxabyte.com/companies/" + slug, logo: org.logo_url ?? undefined, description: org.description ?? undefined, address: org.city ? { "@type": "PostalAddress", addressLocality: org.city, addressCountry: org.country } : undefined }} />
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Companies", path: "/companies" }, { name: org.name, path: "/companies/" + slug }])} />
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
              {branding.premium ? <span className="badge" style={{ marginBottom: 4 }}>Premium employer</span> : null}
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

      <ProfileViewTracker orgId={org.id} />
      {branding.cover_image_url ? <div className="mt-4 overflow-hidden rounded-xl"><img src={branding.cover_image_url} alt={"Cover image for " + org.name} className="h-48 w-full object-cover" /></div> : null}
      {branding.history ? <section className="card mt-4 p-5"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Our history</h2><p className="mt-2 whitespace-pre-line text-sm" style={{ color: "var(--text-secondary)" }}>{branding.history}</p></section> : null}
      {(branding.leadership ?? []).length > 0 ? <section className="card mt-4 p-5"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Leadership</h2><ul className="mt-2 space-y-1 text-sm" style={{ color: "var(--text-secondary)" }}>{branding.leadership.map((person: any) => <li key={person.name}>{person.name} · {person.role}{person.bio ? " — " + person.bio : ""}</li>)}</ul></section> : null}
      {(branding.photos ?? []).length > 0 ? <section className="card mt-4 p-5"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Life at {org.name}</h2><div className="mt-2 grid gap-2 sm:grid-cols-3">{branding.photos.map((photo: any) => <img key={photo.url} src={photo.url} alt={photo.caption ?? org.name} className="h-32 w-full rounded-lg object-cover" loading="lazy" />)}</div></section> : null}
      {(branding.testimonials ?? []).length > 0 ? <section className="card mt-4 p-5"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Employee voices</h2>{branding.testimonials.map((testimonial: any) => <blockquote key={testimonial.quote} className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>“{testimonial.quote}” — {testimonial.name}{testimonial.role ? ", " + testimonial.role : ""}</blockquote>)}</section> : null}
      {(branding.diversity || branding.accessibility || branding.sustainability) ? <section className="card mt-4 p-5"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Diversity, accessibility and sustainability</h2>{branding.diversity ? <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>{branding.diversity}</p> : null}{branding.accessibility ? <p className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>{branding.accessibility}</p> : null}{branding.sustainability ? <p className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>{branding.sustainability}</p> : null}</section> : null}
      {(branding.announcements ?? []).length > 0 ? <section className="card mt-4 p-5"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Announcements</h2>{branding.announcements.map((announcement: any) => <div key={announcement.title} className="mt-2"><p className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>{announcement.title}</p><p className="text-sm" style={{ color: "var(--text-secondary)" }}>{announcement.body}</p></div>)}</section> : null}
      {branding.salary_info ? <section className="card mt-4 p-5"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Pay and benefits</h2><p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>{branding.salary_info}</p></section> : null}
      {branding.interview_insights ? <section className="card mt-4 p-5"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Interview insights</h2><p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>{branding.interview_insights}</p></section> : null}
      <section className="mt-8">
        <h2 className="section-title">Open vacancies</h2>
        <a className="link text-xs" href={"/careers/" + org.slug}>View career site</a>
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          {jobs.jobs.length === 0 ? <p className="text-sm" style={{ color: "var(--text-muted)" }}>No published vacancies right now.</p> : jobs.jobs.map((job) => <JobCard key={job.id} job={job} />)}
        </div>
      </section>
      <section className="mt-8">
        <h2 className="section-title">Employee reviews</h2>
        <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>
          {reviewStats.suppressed ? "Not enough approved reviews to publish an aggregate." : "Overall " + reviewStats.overall + " / 5 from " + reviewStats.reviews + " reviews."}
        </p>
        <div className="mt-3 space-y-3">
          {reviews.reviews.map((review) => (
            <article key={review.id} className="card p-4">
              <div className="flex items-center justify-between"><h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{review.title}</h3><span className="badge">{review.overall_rating} / 5</span></div>
              <p className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>{review.body}</p>
              {review.interview_difficulty ? <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>Interview: {review.interview_difficulty} · outcome {review.interview_outcome ?? "—"}{review.interview_questions ? " · " + review.interview_questions : ""}</p> : null}
              {review.employer_response ? <p className="mt-2 rounded-lg border p-2 text-xs" style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}><strong>Employer response:</strong> {review.employer_response}</p> : null}
              <ReviewActions reviewId={review.id} />
            </article>
          ))}
        </div>
        <ReviewForm orgId={org.id} />
      </section>
    </div>
  );
}
