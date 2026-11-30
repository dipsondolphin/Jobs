import Link from "next/link";
import { pageMetadata } from "@/lib/seo";
import { ArrowRight, BadgeCheck, Briefcase, Layers, ShieldCheck } from "lucide-react";
import { SearchBar } from "@/components/jobs/SearchBar";
import { JobCard } from "@/components/jobs/JobCard";
import { CategoryGrid } from "@/components/CategoryGrid";
import { PromoCarousel } from "@/components/PromoCarousel";
import { CompanyLogo } from "@/components/Logo";
import { cookies } from "next/headers";
import { apiGetSafe } from "@/lib/api";
import type { JobCardData, Organisation, SearchResponse } from "@/lib/types";

export const revalidate = 60;

export const metadata = pageMetadata({ title: "Verified jobs, transparent salaries and a career passport", description: "Search verified vacancies, compare salaries and build a career passport. Employers, universities and graduates across Nigeria and beyond.", path: "/" });

export default async function HomePage() {
  const locale: string = (await cookies()).get("dexxa_locale")?.value === "fr" ? "fr" : (await cookies()).get("dexxa_locale")?.value === "ar" ? "ar" : "en";
  const copy = locale === "ar" ? { badge: "موثوق من أصحاب العمل والجامعات", find: "اعثر على", next: "وظيفتك القادمة", sub: "اكتشف الفرص وطوّر مسارك المهني واعمل مع شركات رائدة. أصحاب عمل موثّقون ورواتب شفافة وجواز سفر مهني يرافقك من الجامعة إلى مجلس الإدارة.", cta: "تصفح الوظائف", browse: "تصفح الشركات", live: "وظيفة متاحة", trusted: "أصحاب عمل موثّقون", free: "لا رسوم للتقديم" } : locale === "fr" ? { badge: "Approuvé par les employeurs et les universités", find: "Trouvez votre", next: "prochain emploi", sub: "Découvrez des opportunités, développez votre carrière et travaillez avec de grandes entreprises. Employeurs vérifiés, salaires transparents et un passeport de carrière qui vous suit du campus au conseil d’administration.", cta: "Voir les emplois", browse: "Parcourir les entreprises", live: "offres actives", trusted: "Employeurs vérifiés", free: "Aucun frais de candidature" } : { badge: "{copy.badge}", find: "Find Your", next: "Next Job", sub: "", cta: "Browse jobs", browse: "Browse companies", live: "live vacancies", trusted: "{copy.trusted}", free: "{copy.free}" };
  const [search, companies] = await Promise.all([
    apiGetSafe<SearchResponse>("/search/jobs?limit=6&sort=recent", { jobs: [], facets: { employmentType: [], arrangement: [], experienceLevel: [], country: [], industry: [] }, total: 0, nextCursor: null }),
    apiGetSafe<{ organisations: Organisation[] }>("/employers?limit=6", { organisations: [] }),
  ]);

  const jobs = search.jobs ?? [];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", "@type": "WebSite", name: "Dexxa Jobs OS", url: "https://jobs.dexxabyte.com", potentialAction: { "@type": "SearchAction", target: "https://jobs.dexxabyte.com/jobs?q={search_term_string}", "query-input": "required name=search_term_string" } }) }} />
    <div>
      <section style={{ background: "linear-gradient(180deg, var(--brand-subtle) 0%, var(--background) 100%)" }}>
        <div className="container-page grid gap-10 py-12 md:py-16 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
          <div>
            <span className="badge badge-brand">Trusted by employers and universities</span>
            <h1 className="mt-4 text-4xl font-bold leading-[1.1] tracking-tight md:text-5xl" style={{ color: "var(--text-primary)" }}>
              {copy.find}<br />
              <span style={{ color: "var(--brand-primary)" }}>{copy.next}</span>
            </h1>
            <p className="mt-4 max-w-lg text-base" style={{ color: "var(--text-secondary)" }}>
              {copy.sub || copy.sub}
            </p>
            <div className="mt-6">
              <SearchBar large />
            </div>
            <div className="mt-6 flex flex-wrap gap-x-8 gap-y-3 text-xs" style={{ color: "var(--text-muted)" }}>
              <div className="flex items-center gap-1.5"><Briefcase size={14} />{search.total} {copy.live}</div>
              <div className="flex items-center gap-1.5"><BadgeCheck size={14} />Verification-first employers</div>
              <div className="flex items-center gap-1.5"><ShieldCheck size={14} />No fees to apply, ever</div>
            </div>
          </div>
          <div className="relative hidden lg:block" aria-hidden>
            <div className="relative overflow-hidden rounded-2xl p-6" style={{ background: "linear-gradient(135deg, #ede9fe 0%, #f5f3ff 45%, #e0f2fe 100%)", boxShadow: "var(--shadow-lg)" }}>
              <div className="grid gap-3">
                <div className="card p-4">
                  <p className="eyebrow">Career readiness</p>
                  <div className="mt-2 flex items-end justify-between">
                    <p className="text-3xl font-bold" style={{ color: "var(--brand-primary)" }}>78%</p>
                    <p className="text-xs" style={{ color: "var(--text-muted)" }}>6 of 8 milestones</p>
                  </div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full" style={{ background: "var(--brand-light)" }}>
                    <div className="h-full rounded-full" style={{ width: "78%", background: "linear-gradient(90deg,#7c3aed,#4c1d95)" }} />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {[["Skills verified", "12"], ["Opportunities", "146"], ["Certifications", "5"]].map(([label, value]) => (
                    <div key={label} className="card p-3">
                      <p className="text-xl font-semibold" style={{ color: "var(--text-primary)" }}>{value}</p>
                      <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>{label}</p>
                    </div>
                  ))}
                </div>
                <div className="card flex items-center gap-3 p-4">
                  <Layers size={18} style={{ color: "var(--brand-primary)" }} />
                  <div>
                    <p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Recruitment pipeline</p>
                    <p className="text-xs" style={{ color: "var(--text-muted)" }}>8,426 applications · 342 hires this quarter</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="container-page space-y-14 py-12">
        <section>
          <div className="mb-4 flex items-end justify-between">
            <h2 className="section-title">Browse by category</h2>
            <Link href="/jobs" className="link text-sm">All categories <ArrowRight size={14} className="inline" /></Link>
          </div>
          <CategoryGrid />
        </section>

        <PromoCarousel />

        <section>
          <div className="mb-4 flex items-end justify-between">
            <div>
              <h2 className="section-title">Featured jobs</h2>
              <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Recently published roles from verified employers.</p>
            </div>
            <Link href="/jobs" className="link text-sm">View all jobs <ArrowRight size={14} className="inline" /></Link>
          </div>
          {jobs.length === 0 ? (
            <div className="card p-8 text-center text-sm" style={{ color: "var(--text-muted)" }}>
              No vacancies are live yet. <Link href="/employer/jobs/new" className="link">Post the first role</Link>.
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-3">
              {jobs.map((job: JobCardData) => <JobCard key={job.id} job={job} />)}
            </div>
          )}
        </section>

        <section>
          <div className="mb-4 flex items-end justify-between">
            <h2 className="section-title">Companies hiring now</h2>
            <Link href="/companies" className="link text-sm">Company directory <ArrowRight size={14} className="inline" /></Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {companies.organisations.length === 0 ? (
              <p className="text-sm" style={{ color: "var(--text-muted)" }}>Employer profiles will appear here as organisations verify.</p>
            ) : companies.organisations.map((org) => (
              <Link key={org.id} href={"/companies/" + org.slug} className="card card-hover flex items-center gap-3 p-4">
                <CompanyLogo name={org.name} logoUrl={org.logo_url} size={40} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{org.name}</p>
                  <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                    {[org.industry, org.city, org.country].filter(Boolean).join(" · ")} · {org.open_jobs} open
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>

        <section className="card grid gap-6 p-6 md:grid-cols-3 md:p-8">
          {[
            ["For candidates", "A free career passport, CV studio, salary intelligence and applications you can actually track.", "/register?kind=candidate"],
            ["For employers", "Verification, structured job posting, a complete ATS and hiring analytics without enterprise pricing.", "/register?kind=employer"],
            ["For universities", "Cohort management, verified credentials and graduate employability analytics with privacy thresholds.", "/universities"],
          ].map(([title, body, href]) => (
            <div key={title}>
              <h3 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>{title}</h3>
              <p className="mt-1.5 text-sm" style={{ color: "var(--text-muted)" }}>{body}</p>
              <Link href={href} className="link mt-3 inline-flex items-center gap-1 text-sm">Get started <ArrowRight size={14} /></Link>
            </div>
          ))}
        </section>
      </div>
    </div>
    </>
  );
}
