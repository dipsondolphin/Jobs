import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { apiGetSafe } from "@/lib/api";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Career passport", robots: { index: false } };

export default async function PublicPassportPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const data = await apiGetSafe<any>("/career/passport/public/" + encodeURIComponent(token), { passport: null, milestones: [] });
  if (!data.passport) notFound();
  const passport = data.passport;
  return (
    <div className="container-page max-w-2xl py-10">
      <p className="eyebrow">Career passport</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>{passport.programme ?? "Student"}{passport.institution_name ? " · " + passport.institution_name : ""}</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Level {passport.level ?? "—"} · readiness {passport.readiness ?? 0}%{passport.expected_graduation ? " · expected graduation " + new Date(passport.expected_graduation).toLocaleDateString("en-GB") : ""}</p>
      <section className="card mt-5 p-5">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Milestones</h2>
        <ul className="mt-3 space-y-2">
          {(data.milestones ?? []).map((milestone: any) => (
            <li key={milestone.key} className="flex items-center justify-between text-sm"><span style={{ color: "var(--text-secondary)" }}>{milestone.label}</span><span className="badge">{milestone.status}</span></li>
          ))}
        </ul>
      </section>
      <Link href="/" className="btn btn-primary btn-sm mt-4">Explore jobs</Link>
    </div>
  );
}
