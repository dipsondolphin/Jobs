import { mediaSrcSet } from "@/lib/media";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { pageMetadata, breadcrumbJsonLd } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";

export const revalidate = 300;
interface PageProps { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const data = await apiGetSafe<{ institution: { name: string } | null }>("/universities/" + slug, { institution: null });
  return pageMetadata({ title: data.institution?.name ?? "Institution", description: "Programmes, employability outcomes and graduate opportunities at " + (data.institution?.name ?? "this institution") + ".", path: "/universities/" + slug, image: "/api/og/university/" + slug });
}

export default async function UniversityPage({ params }: PageProps) {
  const { slug } = await params;
  const data = await apiGetSafe<any>("/universities/" + slug, { institution: null, programmes: [] });
  if (!data.institution) notFound();
  const institution = data.institution;

  return (
    <div className="container-page py-8">
      <JsonLd data={{ "@context": "https://schema.org", "@type": "CollegeOrUniversity", name: institution.name, url: "https://jobs.dexxabyte.com/universities/" + slug, address: institution.city ? { "@type": "PostalAddress", addressLocality: institution.city, addressCountry: institution.country } : undefined }} />
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Universities", path: "/universities" }, { name: institution.name, path: "/universities/" + slug }])} />
      <nav aria-label="Breadcrumb" className="mb-4 text-xs" style={{ color: "var(--text-muted)" }}>
        <Link href="/" className="hover:underline">Home</Link> / <Link href="/universities" className="hover:underline">Universities</Link> / <span>{institution.name}</span>
      </nav>
      <header className="card p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            {institution.logo_url ? <img src={institution.logo_url} srcSet={mediaSrcSet(institution.logo_url)} sizes="56px" alt={institution.name + " logo"} width={56} height={56} loading="lazy" decoding="async" className="mb-2 rounded-lg" /> : null}
            <h1 className="text-2xl font-bold" style={{ color: "var(--text-primary)" }}>{institution.name}</h1>
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>{[institution.city, institution.region, institution.country].filter(Boolean).join(", ")} · {institution.type}</p>
          </div>
          <span className={institution.verification_status === "verified" ? "badge badge-success" : "badge"}>{institution.verification_status}</span>
        </div>
        <p className="mt-4 text-sm" style={{ color: "var(--text-secondary)" }}>{institution.description}</p>
        <p className="mt-3 text-xs" style={{ color: "var(--text-muted)" }}>{data.sourceNote}</p>
      </header>

      <section className="mt-8">
        <h2 className="section-title">Programmes</h2>
        <div className="mt-3 card divide-y" style={{ borderColor: "var(--border)" }}>
          {data.programmes.length === 0 ? (
            <p className="p-5 text-sm" style={{ color: "var(--text-muted)" }}>Programme data has not been published for this institution.</p>
          ) : data.programmes.map((programme: any) => (
            <div key={programme.id} className="flex items-center justify-between gap-3 p-4">
              <div>
                <p className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>{programme.name}</p>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>{programme.level} · {programme.field ?? "General"}</p>
              </div>
              <span className="badge">{programme.duration_years ? programme.duration_years + " years" : "—"}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
