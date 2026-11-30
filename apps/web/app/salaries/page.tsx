import type { Metadata } from "next";
import Link from "next/link";
import { SalarySubmitForm } from "./SalarySubmitForm";
import { SalaryTools } from "@/components/salaries/SalaryTools";
import { apiGetSafe } from "@/lib/api";
import { formatSalary } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({ title: "Salary benchmarks by role and country", description: "Median, 25th and 75th percentile pay by role and country from verified postings and anonymous submissions.", path: "/salaries" });
export const revalidate = 120;

interface PageProps { searchParams: Promise<{ title?: string; country?: string; experience?: string }> }

export default async function SalariesPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const title = params.title ?? "";
  const country = params.country ?? "NG";
  const experience = params.experience ?? "";

  const query = new URLSearchParams();
  if (title) query.set("title", title);
  if (country) query.set("country", country);
  if (experience) query.set("experience", experience);

  const [overview, benchmark, negotiation] = await Promise.all([
    apiGetSafe<{ countries: Array<{ country: string; submissions: number; titles: number }>; totalSubmissions: number }>("/salaries/overview", { countries: [], totalSubmissions: 0 }),
    apiGetSafe<any>("/salaries/benchmark?" + query.toString(), { suppressed: true, sampleSize: 0, minimumSample: 5, submissionsNeeded: 5, note: "No data yet." }),
    title ? apiGetSafe<any>("/salaries/negotiation?" + query.toString(), { suppressed: true, guidance: null }) : Promise.resolve({ suppressed: true, guidance: null }),
  ]);

  const money = (value: number | null | undefined, currency: string | null | undefined, period: string | null | undefined) =>
    value == null ? "—" : formatSalary(value, value, currency ?? "NGN", period ?? "year")?.split(" – ")[0] ?? String(value);

  return (
    <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", "@type": "Dataset", name: "Salary benchmarks", description: "Privacy-thresholded salary benchmarks by role, country and experience, including gross-to-net calculators and cost-of-living comparisons.", creator: { "@type": "Organization", name: "Dexxa Jobs OS" }, license: "https://jobs.dexxabyte.com/terms" }) }} />
    <div className="container-page py-8">
      <div className="max-w-2xl">
        <p className="eyebrow">Salary intelligence</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight md:text-3xl" style={{ color: "var(--text-primary)" }}>Know what the market pays</h1>
        <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>
          Benchmarks are computed from employer-published ranges and anonymous candidate submissions. We never publish a
          statistic for fewer than {benchmark.minimumSample ?? 5} submissions.
        </p>
      </div>

      <form className="card mt-5 grid gap-3 p-4 sm:grid-cols-[2fr_1fr_1fr_auto]" action="/salaries" method="get">
        <div>
          <label className="label" htmlFor="title">Job title</label>
          <input id="title" name="title" className="input" defaultValue={title} placeholder="Software Engineer" />
        </div>
        <div>
          <label className="label" htmlFor="country">Country</label>
          <select id="country" name="country" className="input" defaultValue={country}>
            <option value="NG">Nigeria</option><option value="GH">Ghana</option><option value="KE">Kenya</option>
            <option value="ZA">South Africa</option><option value="GB">United Kingdom</option><option value="US">United States</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="experience">Experience</label>
          <select id="experience" name="experience" className="input" defaultValue={experience}>
            <option value="">Any</option><option value="entry">Entry</option><option value="junior">Junior</option>
            <option value="mid">Mid</option><option value="senior">Senior</option><option value="lead">Lead</option><option value="executive">Executive</option>
          </select>
        </div>
        <div className="flex items-end"><button type="submit" className="btn btn-primary w-full">Compare</button></div>
      </form>

      <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_380px]">
        <section className="card p-6">
          <div className="flex items-baseline justify-between">
            <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>{title || "All roles"} · {country}</h2>
            <span className="badge">{benchmark.sampleSize ?? 0} submissions</span>
          </div>

          {benchmark.suppressed ? (
            <div className="mt-4 rounded-lg p-4 text-sm" style={{ background: "var(--color-warning-bg)", color: "var(--color-warning)" }}>
              <p className="font-medium">Not enough data to publish a benchmark</p>
              <p className="mt-1">{benchmark.note}</p>
              {benchmark.submissionsNeeded ? <p className="mt-1">{benchmark.submissionsNeeded} more submission(s) needed.</p> : null}
            </div>
          ) : (
            <>
              <p className="mt-3 text-3xl font-semibold" style={{ color: "var(--brand-primary)" }}>
                {money(benchmark.median, benchmark.currency, benchmark.period)}
                <span className="ml-2 text-sm font-normal" style={{ color: "var(--text-muted)" }}>median · {benchmark.period}</span>
              </p>
              <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[["25th percentile", benchmark.p25], ["Median", benchmark.median], ["75th percentile", benchmark.p75], ["Annualised median", benchmark.annualisedMedian]].map(([label, value]) => (
                  <div key={String(label)} className="rounded-lg p-3" style={{ background: "var(--surface-secondary)" }}>
                    <dt className="text-[11px]" style={{ color: "var(--text-muted)" }}>{label}</dt>
                    <dd className="mt-1 text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{money(Number(value), benchmark.currency, label === "Annualised median" ? "year" : benchmark.period)}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-xs" style={{ color: "var(--text-muted)" }}>
                Based on {benchmark.sampleSize} submissions · currency {benchmark.currency} · source: employer postings and anonymous candidates.
                Sample size and source are always disclosed; no individual record is ever shown.
              </p>
            </>
          )}
        </section>

        <div className="space-y-4">
          <SalarySubmitForm country={country} />
          {negotiation?.guidance ? (
            <section className="card p-5">
              <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Negotiation guidance</h2>
              <ul className="mt-2 space-y-1 text-sm" style={{ color: "var(--text-secondary)" }}>
                {negotiation.guidance.map((line: string) => <li key={line}>• {line}</li>)}
              </ul>
              <p className="mt-2 text-[11px]" style={{ color: "var(--text-muted)" }}>Anchors are percentile-derived; always negotiate on total compensation.</p>
            </section>
          ) : null}
        </div>
      </div>

      <section className="mt-8">
        <h2 className="section-title">Salary tools</h2>
        <div className="mt-3"><SalaryTools /></div>
      </section>

      <section className="mt-8">
        <h2 className="section-title">Coverage</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {overview.countries.map((row) => (
            <Link key={row.country} href={"/salaries?country=" + row.country} className="card card-hover flex items-center justify-between p-4">
              <span className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>{row.country}</span>
              <span className="text-xs" style={{ color: "var(--text-muted)" }}>{row.submissions} submissions · {row.titles} titles</span>
            </Link>
          ))}
          {overview.countries.length === 0 ? <p className="text-sm" style={{ color: "var(--text-muted)" }}>No salary data yet. Publish a job with a salary to seed the market.</p> : null}
        </div>
      </section>
    </div>
    </>
  );
}
