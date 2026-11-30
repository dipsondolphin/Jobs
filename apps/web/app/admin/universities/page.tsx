import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { UniversityLogoRow } from "@/components/admin/UniversityLogoRow";

export const metadata: Metadata = { title: "University logos", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AdminUniversitiesPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/admin/universities");
  const data = await apiGetSafe<{ institutions: any[] }>("/universities?limit=100", { institutions: [] }, { token: session.token });
  return (
    <div className="container-page max-w-3xl py-8">
      <p className="eyebrow">Admin</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>University logos</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}><a href="/api/export/universities" className="link">Export institutions CSV</a> · Upload a logo; images are resized to 64/128/256 WebP and served with responsive srcset.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-4">
        {[["Institutions", data.institutions.length], ["Verified", data.institutions.filter((institution) => institution.verification_status === "verified").length], ["Claimed", data.institutions.filter((institution) => institution.claimed_by).length], ["Countries", new Set(data.institutions.map((institution) => institution.country)).size]].map(([label, value]) => <div key={String(label)} className="card p-4"><p className="text-xs uppercase" style={{ color: "var(--text-muted)" }}>{label}</p><p className="mt-1 text-2xl font-semibold" style={{ color: "var(--text-primary)" }}>{value}</p></div>)}
      </div>
      <ul className="mt-5 card px-5">{data.institutions.map((institution) => <UniversityLogoRow key={institution.id} id={institution.id} name={institution.name} slug={institution.slug} logoUrl={institution.logo_url} />)}</ul>
    </div>
  );
}
