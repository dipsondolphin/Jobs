import type { Metadata } from "next";
import Link from "next/link";
import { SlidersHorizontal, X } from "lucide-react";
import { SearchBar } from "@/components/jobs/SearchBar";
import { JobCard } from "@/components/jobs/JobCard";
import { SortSelect } from "@/components/jobs/SortSelect";
import { SaveSearchButton } from "@/components/jobs/SaveSearchButton";
import { getSession } from "@/lib/auth";
import { EmptyState } from "@/components/ui/EmptyState";
import { apiGetSafe, apiPostSafe } from "@/lib/api";
import { titleCase } from "@/lib/format";
import type { SearchResponse } from "@/lib/types";

export const metadata: Metadata = {
  alternates: { canonical: "/jobs", languages: { en: "/jobs", "x-default": "/jobs" } },
  title: "Search jobs",
  description: "Search verified vacancies by role, location, salary, remote eligibility and graduate programmes.",
  openGraph: { title: "Search verified jobs", description: "Filter verified vacancies by role, location, salary and remote eligibility.", images: [{ url: "/api/og/default", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", images: ["/api/og/default"] },
};

export const revalidate = 30;

interface PageProps { searchParams: Promise<Record<string, string | string[] | undefined>> }

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function JobsPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const q = first(params.q) ?? "";
  const city = first(params.city) ?? "";
  const country = first(params.country) ?? "";
  const remote = first(params.remote) === "true";
  const employmentType = first(params.employmentType) ?? "";
  const experienceLevel = first(params.experienceLevel) ?? "";
  const minSalary = first(params.minSalary) ?? "";
  const sort = first(params.sort) ?? "relevance";
  const cursor = first(params.cursor) ?? "";

  const query = new URLSearchParams();
  if (q) query.set("q", q);
  if (city) query.set("city", city);
  if (country) query.set("country", country);
  if (remote) query.set("remote", "true");
  if (employmentType) query.set("employmentType", employmentType);
  if (experienceLevel) query.set("experienceLevel", experienceLevel);
  if (minSalary) query.set("minSalary", minSalary);
  if (sort) query.set("sort", sort);
  if (cursor) query.set("cursor", cursor);
  query.set("limit", "12");

  const session = await getSession();
  const sponsored = await apiGetSafe<{ campaign: any }>("/ads/active", { campaign: null });
  if (sponsored.campaign) await apiPostSafe("/ads/" + sponsored.campaign.id + "/impression", {}, { recorded: false });
  if (session && q) await apiPostSafe("/candidates/me/activity", { type: "search", query: q }, { recorded: false }, { token: session.token });
  const data = await apiGetSafe<SearchResponse>("/search/jobs?" + query.toString(), {
    jobs: [], facets: { employmentType: [], arrangement: [], experienceLevel: [], country: [], industry: [] },
    total: 0, nextCursor: null,
  });
  const jobListLd = { "@context": "https://schema.org", "@type": "ItemList", name: "Job search results", itemListElement: (data.jobs ?? []).slice(0, 50).map((job, index) => ({ "@type": "ListItem", position: index + 1, item: { "@type": "JobPosting", title: job.title, url: "/jobs/" + job.id, hiringOrganization: { "@type": "Organization", name: job.companyName } } })) };

  function href(overrides: Record<string, string | null>): string {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries({ q, city, country, remote: remote ? "true" : "", employmentType, experienceLevel, minSalary, sort })) {
      if (value) next.set(key, value);
    }
    for (const [key, value] of Object.entries(overrides)) {
      if (value === null || value === "") next.delete(key);
      else next.set(key, value);
    }
    return "/jobs" + (next.size ? "?" + next.toString() : "");
  }

  const activeFilters = [
    remote ? { label: "Remote", clear: href({ remote: null }) } : null,
    employmentType ? { label: titleCase(employmentType), clear: href({ employmentType: null }) } : null,
    experienceLevel ? { label: titleCase(experienceLevel), clear: href({ experienceLevel: null }) } : null,
    minSalary ? { label: "From " + minSalary, clear: href({ minSalary: null }) } : null,
    country ? { label: country, clear: href({ country: null }) } : null,
  ].filter(Boolean) as Array<{ label: string; clear: string }>;

  return (
    <div className="container-page py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jobListLd) }} />
      <nav aria-label="Breadcrumb" className="mb-4 text-xs" style={{ color: "var(--text-muted)" }}>
        <Link href="/" className="hover:underline">Home</Link> <span aria-hidden>/</span> <span>Jobs</span>
      </nav>

      <div className="mb-5">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl" style={{ color: "var(--text-primary)" }}>
          {q ? "Results for “" + q + "”" : "Global job directory"}
        </h1>
        <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>{data.total} vacancies match your search.</p>
      </div>

      <SearchBar initialQuery={q} initialLocation={city} />

      <div className="mt-3 flex justify-end"><SaveSearchButton signedIn={Boolean(session)} /></div>

      {sponsored.campaign ? (
        <section className="card mt-4 border-l-4 p-4" style={{ borderLeftColor: "var(--brand-primary)" }} aria-label="Sponsored job">
          <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>Sponsored</p>
          <Link href={"/ads/click/" + sponsored.campaign.id} className="mt-1 block text-base font-semibold" style={{ color: "var(--text-primary)" }}>{sponsored.campaign.headline ?? sponsored.campaign.title}</Link>
          <p className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>{sponsored.campaign.title}</p>
        </section>
      ) : null}

      <div className="mt-6 grid gap-6 lg:grid-cols-[260px_1fr]">
        <aside className="space-y-5" aria-label="Filters">
          <div className="card p-4">
            <div className="flex items-center gap-2">
              <SlidersHorizontal size={15} style={{ color: "var(--brand-primary)" }} />
              <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Filters</h2>
            </div>

            <fieldset className="mt-4">
              <legend className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>Work arrangement</legend>
              <ul className="mt-2 space-y-1">
                <li><Link className="text-sm" style={{ color: remote ? "var(--brand-primary)" : "var(--text-secondary)", fontWeight: remote ? 600 : 400 }} href={href({ remote: remote ? null : "true", cursor: null })}>Remote only</Link></li>
                {data.facets.arrangement.map((facet) => (
                  <li key={facet.value} className="flex items-center justify-between gap-2 text-sm">
                    <span style={{ color: "var(--text-secondary)" }}>{titleCase(facet.value)}</span>
                    <span className="badge">{facet.count}</span>
                  </li>
                ))}
              </ul>
            </fieldset>

            <fieldset className="mt-5">
              <legend className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>Employment type</legend>
              <ul className="mt-2 space-y-1">
                {data.facets.employmentType.length === 0 ? <li className="text-xs" style={{ color: "var(--text-muted)" }}>No data yet</li> : data.facets.employmentType.map((facet) => {
                  const active = employmentType === facet.value;
                  return (
                    <li key={facet.value} className="flex items-center justify-between gap-2">
                      <Link className="text-sm" style={{ color: active ? "var(--brand-primary)" : "var(--text-secondary)", fontWeight: active ? 600 : 400 }}
                        href={href({ employmentType: active ? null : facet.value, cursor: null })}>{titleCase(facet.value)}</Link>
                      <span className="badge">{facet.count}</span>
                    </li>
                  );
                })}
              </ul>
            </fieldset>

            <fieldset className="mt-5">
              <legend className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>Experience</legend>
              <ul className="mt-2 space-y-1">
                {data.facets.experienceLevel.slice(0, 6).map((facet) => {
                  const active = experienceLevel === facet.value;
                  return (
                    <li key={facet.value} className="flex items-center justify-between gap-2">
                      <Link className="text-sm" style={{ color: active ? "var(--brand-primary)" : "var(--text-secondary)", fontWeight: active ? 600 : 400 }}
                        href={href({ experienceLevel: active ? null : facet.value, cursor: null })}>{titleCase(facet.value)}</Link>
                      <span className="badge">{facet.count}</span>
                    </li>
                  );
                })}
              </ul>
            </fieldset>

            <fieldset className="mt-5">
              <legend className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>Location</legend>
              <ul className="mt-2 space-y-1">
                {data.facets.country.slice(0, 6).map((facet) => {
                  const active = country === facet.value;
                  return (
                    <li key={facet.value} className="flex items-center justify-between gap-2">
                      <Link className="text-sm" style={{ color: active ? "var(--brand-primary)" : "var(--text-secondary)", fontWeight: active ? 600 : 400 }}
                        href={href({ country: active ? null : facet.value, cursor: null })}>{facet.value}</Link>
                      <span className="badge">{facet.count}</span>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          </div>

          <div className="card p-4">
            <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Salary transparency</h2>
            <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>Only roles that publish a salary range can be filtered by pay.</p>
            <ul className="mt-2 space-y-1 text-sm">
              {[["500000", "From 500,000"], ["1000000", "From 1,000,000"], ["5000000", "From 5,000,000"]].map(([value, label]) => (
                <li key={value}>
                  <Link style={{ color: minSalary === value ? "var(--brand-primary)" : "var(--text-secondary)", fontWeight: minSalary === value ? 600 : 400 }}
                    href={href({ minSalary: minSalary === value ? null : value, cursor: null })}>{label}</Link>
                </li>
              ))}
            </ul>
          </div>
        </aside>

        <section aria-label="Job results">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {activeFilters.map((filter) => (
                <Link key={filter.label} href={filter.clear} className="badge badge-brand gap-1">
                  {filter.label} <X size={11} aria-label={"Remove " + filter.label} />
                </Link>
              ))}
            </div>
            <SortSelect value={sort} />
          </div>

          {data.jobs.length === 0 ? (
            <EmptyState title="No vacancies matched" description="Try removing a filter, widening the location, or searching a broader keyword."
              action={<Link href="/jobs" className="btn btn-secondary">Reset filters</Link>} />
          ) : (
            <div className="space-y-3">
              {data.jobs.map((job) => <JobCard key={job.id} job={job} />)}
            </div>
          )}

          {data.nextCursor ? (
            <div className="mt-5 flex justify-center">
              <Link href={href({ cursor: data.nextCursor })} className="btn btn-secondary">Load more jobs</Link>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
