import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { formatSalary, titleCase } from "@/lib/format";

interface PageProps { params: Promise<{ country: string; title: string }> }

function pretty(slug: string): string { return slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()); }

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { country, title } = await params;
  const role = pretty(decodeURIComponent(title));
  const code = country.toUpperCase();
  return {
    title: role + " salary in " + code,
    description: "Median, 25th and 75th percentile pay for " + role + " in " + code + ", computed from verified employer postings and anonymous submissions.",
    alternates: { canonical: "/salaries/" + country + "/" + title },
  };
}

export default async function SalaryLanding({ params }: PageProps) {
  const { country, title } = await params;
  const code = country.toUpperCase();
  const role = pretty(decodeURIComponent(title));
  const benchmark = await apiGetSafe<any>("/salaries/benchmark?title=" + encodeURIComponent(role) + "&country=" + code, { suppressed: true, sampleSize: 0 });
  if (benchmark.suppressed && (benchmark.sampleSize ?? 0) === 0) notFound();
  const money = (value: number) => formatSalary(value, value, benchmark.currency ?? "NGN", benchmark.period ?? "year")?.split(" – ")[0] ?? String(value);

  return (
    <div className="container-page max-w-3xl py-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", "@type": "WebPage", name: role + " salary in " + code, description: "Median and percentile pay for " + role + " in " + code, url: "/salaries/" + country + "/" + title }) }} />
      <nav aria-label="Breadcrumb" className="mb-4 text-xs" style={{ color: "var(--text-muted)" }}>
        <Link href="/" className="hover:underline">Home</Link> / <Link href="/salaries" className="hover:underline">Salaries</Link> / <span>{role} · {code}</span>
      </nav>
      <h1 className="text-2xl font-bold tracking-tight md:text-3xl" style={{ color: "var(--text-primary)" }}>{role} salary in {code}</h1>
      <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>
        Computed from {benchmark.sampleSize} submissions, including employer-published ranges. Statistics are withheld below the privacy threshold.
      </p>

      {benchmark.suppressed ? (
        <div className="card mt-5 p-5 text-sm" style={{ background: "var(--color-warning-bg)", color: "var(--color-warning)" }}>{benchmark.note}</div>
      ) : (
        <dl className="mt-5 grid gap-3 sm:grid-cols-3">
          {[["25th percentile", benchmark.p25], ["Median", benchmark.median], ["75th percentile", benchmark.p75]].map(([label, value]) => (
            <div key={String(label)} className="card p-5">
              <dt className="text-xs" style={{ color: "var(--text-muted)" }}>{label}</dt>
              <dd className="mt-1 text-xl font-semibold" style={{ color: "var(--text-primary)" }}>{money(Number(value))}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="card mt-5 p-5">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Same role, other markets</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          {["NG", "GH", "KE", "ZA", "GB", "US"].filter((c) => c !== code).map((c) => (
            <Link key={c} href={"/salaries/" + c.toLowerCase() + "/" + title} className="btn btn-secondary btn-sm">{c}</Link>
          ))}
        </div>
      </div>

      <p className="mt-4 text-xs" style={{ color: "var(--text-muted)" }}>
        Source: Dexxa Jobs OS submissions. Salary data is indicative and must not be presented as a guarantee of pay.
      </p>
    </div>
  );
}
