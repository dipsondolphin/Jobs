import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import type { SearchResponse } from "@/lib/types";

const COUNTRIES: Record<string, { name: string; city: string }> = {
  NG: { name: "Nigeria", city: "Lagos" }, GH: { name: "Ghana", city: "Accra" },
  KE: { name: "Kenya", city: "Nairobi" }, ZA: { name: "South Africa", city: "Johannesburg" },
  GB: { name: "United Kingdom", city: "London" }, US: { name: "United States", city: "New York" },
};

export async function generateStaticParams() { return Object.keys(COUNTRIES).map((code) => ({ code: code.toLowerCase() })); }

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  const country = COUNTRIES[code.toUpperCase()];
  if (!country) return { title: "Not found" };
  return { title: "Jobs in " + country.name, description: "Verified vacancies, salaries and employers in " + country.name + ".", alternates: { canonical: "/country/" + code.toLowerCase() } };
}

export default async function CountryPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const upper = code.toUpperCase();
  const country = COUNTRIES[upper];
  if (!country) notFound();
  const search = await apiGetSafe<SearchResponse>("/search/jobs?country=" + upper + "&limit=12&sort=recent", {
    jobs: [], facets: { employmentType: [], arrangement: [], experienceLevel: [], country: [], industry: [] }, total: 0, nextCursor: null,
  });
  const roles = [["software-engineer", "Software Engineer"], ["accountant", "Accountant"], ["sales-manager", "Sales Manager"], ["product-manager", "Product Manager"]];

  return (
    <div className="container-page py-10">
      <nav aria-label="Breadcrumb" className="text-xs" style={{ color: "var(--text-muted)" }}><Link href="/" className="hover:underline">Home</Link> / <span>{country.name}</span></nav>
      <h1 className="mt-2 text-2xl font-bold tracking-tight md:text-3xl" style={{ color: "var(--text-primary)" }}>Jobs in {country.name}</h1>
      <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>{search.total} verified vacancies across {country.name}. Salary benchmarks are available by role.</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_300px]">
        <section>
          <h2 className="text-lg font-semibold" style={{ color: "var(--text-primary)" }}>Latest vacancies</h2>
          <div className="mt-3 space-y-3">
            {search.jobs.map((job) => (
              <Link key={job.id} href={"/jobs/" + job.id} className="card block p-4 hover:opacity-90">
                <p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{job.title}</p>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>{job.companyName} · {country.city}</p>
              </Link>
            ))}
            {search.jobs.length === 0 ? <p className="card p-5 text-sm" style={{ color: "var(--text-muted)" }}>No vacancies in this country yet.</p> : null}
          </div>
          <Link href={"/jobs?country=" + upper} className="btn btn-primary btn-sm mt-4">Browse all {country.name} jobs</Link>
        </section>
        <aside className="card h-fit p-5">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Salary benchmarks</h2>
          <ul className="mt-3 space-y-2">{roles.map(([slug, label]) => <li key={slug}><Link className="link text-sm" href={"/salaries/" + upper.toLowerCase() + "/" + slug}>{label} salary</Link></li>)}</ul>
          <h2 className="mt-5 text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Other countries</h2>
          <div className="mt-2 flex flex-wrap gap-2">{Object.entries(COUNTRIES).filter(([key]) => key !== upper).map(([key, value]) => <Link key={key} className="btn btn-secondary btn-sm" href={"/country/" + key.toLowerCase()}>{value.name}</Link>)}</div>
        </aside>
      </div>
    </div>
  );
}
