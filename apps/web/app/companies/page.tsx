import type { Metadata } from "next";
import Link from "next/link";
import { MapPin, BadgeCheck, Briefcase } from "lucide-react";
import { CompanyLogo } from "@/components/Logo";
import { apiGetSafe } from "@/lib/api";
import { titleCase } from "@/lib/format";
import type { Organisation } from "@/lib/types";

export const metadata: Metadata = { alternates: { canonical: "/companies", languages: { en: "/companies", "x-default": "/companies" } }, title: "Companies", description: "Explore verified employers hiring on Dexxa Jobs OS.", openGraph: { title: "Verified employers on Dexxa Jobs OS", description: "Explore verified employers hiring on Dexxa Jobs OS.", type: "website", images: [{ url: "/api/og/default", width: 1200, height: 630 }] }, twitter: { card: "summary_large_image", images: ["/api/og/default"] } };
export const revalidate = 60;

export default async function CompaniesPage() {
  const data = await apiGetSafe<{ organisations: Organisation[] }>("/employers?limit=50", { organisations: [] });
  const itemList = { "@context": "https://schema.org", "@type": "ItemList", name: "Verified employers", itemListElement: data.organisations.slice(0, 50).map((organisation, index) => ({ "@type": "ListItem", position: index + 1, item: { "@type": "Organization", name: organisation.name, url: "/companies/" + organisation.slug } })) };
  return (
    <div className="container-page py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(itemList) }} />
      <h1 className="text-2xl font-bold tracking-tight md:text-3xl" style={{ color: "var(--text-primary)" }}>Company directory</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>{data.organisations.length} organisations · verification status is shown on every profile.</p>

      <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {data.organisations.map((org) => (
          <Link key={org.id} href={"/companies/" + org.slug} className="card card-hover p-5">
            <div className="flex items-start gap-3">
              <CompanyLogo name={org.name} logoUrl={org.logo_url} size={44} />
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 truncate text-base font-semibold" style={{ color: "var(--text-primary)" }}>
                  {org.name}
                  {org.verification_status === "verified" ? <BadgeCheck size={15} style={{ color: "var(--brand-primary)" }} aria-label="Verified" /> : null}
                </p>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>{titleCase(org.type)} · {org.industry ? titleCase(org.industry) : "Industry not set"}</p>
              </div>
            </div>
            <p className="mt-3 line-clamp-2 text-sm" style={{ color: "var(--text-secondary)" }}>{org.description ?? "No company description yet."}</p>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={{ color: "var(--text-muted)" }}>
              <span className="inline-flex items-center gap-1"><MapPin size={12} />{[org.city, org.country].filter(Boolean).join(", ")}</span>
              <span className="inline-flex items-center gap-1"><Briefcase size={12} />{org.open_jobs} open roles</span>
              {org.verification_status === "verified" ? <span className="badge badge-brand">Verified</span> : <span className="badge">Unverified</span>}
            </div>
          </Link>
        ))}
      </div>
      {data.organisations.length === 0 ? <div className="card mt-6 p-8 text-center text-sm" style={{ color: "var(--text-muted)" }}>No organisations are listed yet.</div> : null}
    </div>
  );
}
