import type { Metadata } from "next";
import Link from "next/link";
import { GraduationCap, MapPin } from "lucide-react";
import { apiGetSafe } from "@/lib/api";
import type { Institution } from "@/lib/types";

export const metadata: Metadata = { alternates: { canonical: "/universities", languages: { en: "/universities", "x-default": "/universities" } }, title: "Universities", description: "Global institution directory with programmes, cohorts and employability analytics.", openGraph: { title: "University directory", description: "Programmes, cohorts and employability analytics.", type: "website", images: [{ url: "/api/og/default", width: 1200, height: 630 }] }, twitter: { card: "summary_large_image", images: ["/api/og/default"] } };
export const revalidate = 300;

export default async function UniversitiesPage() {
  const data = await apiGetSafe<{ institutions: Institution[] }>("/universities?limit=100", { institutions: [] });
  const itemList = { "@context": "https://schema.org", "@type": "ItemList", name: "Universities", itemListElement: data.institutions.slice(0, 100).map((institution, index) => ({ "@type": "ListItem", position: index + 1, item: { "@type": "CollegeOrUniversity", name: institution.name, url: "/universities/" + institution.slug } })) };
  return (
    <div className="container-page py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(itemList) }} />
      <h1 className="text-2xl font-bold tracking-tight md:text-3xl" style={{ color: "var(--text-primary)" }}>Global university directory</h1>
      <p className="mt-1 max-w-2xl text-sm" style={{ color: "var(--text-muted)" }}>
        Reference data is clearly labelled until an institution claims and verifies its profile. We never publish statistics for cohorts smaller than five graduates.
      </p>
      <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {data.institutions.map((institution) => (
          <Link key={institution.id} href={"/universities/" + institution.slug} className="card card-hover p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg" style={{ background: "var(--brand-subtle)", color: "var(--brand-primary)" }}><GraduationCap size={19} /></span>
              <div className="min-w-0">
                <p className="truncate text-base font-semibold" style={{ color: "var(--text-primary)" }}>{institution.name}</p>
                <p className="flex items-center gap-1 text-xs" style={{ color: "var(--text-muted)" }}><MapPin size={12} />{[institution.city, institution.region, institution.country].filter(Boolean).join(", ")}</p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs" style={{ color: "var(--text-muted)" }}>
              <span className="badge">{institution.type}</span>
              <span>{institution.programme_count} programmes</span>
              {institution.founded_year ? <span>Est. {institution.founded_year}</span> : null}
              <span className={institution.verification_status === "verified" ? "badge badge-success" : "badge"}>{institution.verification_status}</span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
