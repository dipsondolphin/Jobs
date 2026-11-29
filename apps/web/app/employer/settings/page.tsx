import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { BranchManager } from "@/components/employer/BranchManager";
import { DomainVerification } from "@/components/employer/DomainVerification";
import { SubsidiaryManager } from "@/components/employer/SubsidiaryManager";
import { RenewVerification } from "@/components/employer/RenewVerification";

export const metadata: Metadata = { title: "Organisation settings", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function EmployerSettingsPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/employer/settings");
  const [data, activity] = await Promise.all([
    apiGetSafe<{ organisation: any }>("/employers/me", { organisation: null }, { token: session.token }),
    apiGetSafe<any>("/org/reports/activity", { applications30d: 0, upcomingInterviews: 0, stages: [] }, { token: session.token }),
  ]);
  const org = data.organisation;
  if (!org) return <div className="container-page py-12"><p className="text-sm">No organisation yet.</p></div>;
  return (
    <div className="container-page max-w-3xl py-8">
      <p className="eyebrow">Employer</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Organisation settings</h1>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><p className="text-xs" style={{ color: "var(--text-muted)" }}>Status</p><p className="text-sm font-semibold capitalize" style={{ color: org.status === "suspended" ? "var(--color-danger)" : "var(--color-success)" }}>{org.status}</p></div>
        <div className="card p-4"><p className="text-xs" style={{ color: "var(--text-muted)" }}>Verification</p><p className="text-sm font-semibold capitalize" style={{ color: "var(--text-primary)" }}>{org.verification_status}</p></div>
        <div className="card p-4"><p className="text-xs" style={{ color: "var(--text-muted)" }}>Locations</p><p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{(org.locations ?? []).length}</p></div>
      </div>
      {org.status === "suspended" ? <p className="mt-3 rounded-lg border p-3 text-sm" style={{ borderColor: "var(--color-danger)", color: "var(--color-danger)" }}>This organisation is suspended{org.suspended_reason ? ": " + org.suspended_reason : "."}</p> : null}
      <section className="card mt-5 p-5">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Activity (last 30 days)</h2>
        <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>{activity.applications30d} applications · {activity.upcomingInterviews} upcoming interviews</p>
        <ul className="mt-2 space-y-1 text-xs" style={{ color: "var(--text-muted)" }}>{(activity.stages ?? []).map((stage: any) => <li key={stage.stage}>{stage.stage}: {stage.n}</li>)}</ul>
      </section>
      <SubsidiaryManager org={org} />
      <DomainVerification orgId={org.id} />
      <BranchManager orgId={org.id} />
      <section className="card mt-5 p-5">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Locations</h2>
        <ul className="mt-2 space-y-1 text-sm" style={{ color: "var(--text-secondary)" }}>{(org.locations ?? []).map((location: any) => <li key={location.label}>{location.label} · {location.city}, {location.country}{location.isHq ? " · HQ" : ""}</li>)}{(org.locations ?? []).length === 0 ? <li style={{ color: "var(--text-muted)" }}>No locations added.</li> : null}</ul>
      </section>
      {org.verification_status === "verified" ? <RenewVerification orgId={org.id} /> : null}
      <div className="mt-5 flex flex-wrap gap-2">
        <Link className="btn btn-secondary btn-sm" href="/pricing">Billing plans</Link>
        <Link className="btn btn-secondary btn-sm" href="/employer/branding">Branding</Link>
        <Link className="btn btn-secondary btn-sm" href="/employer/team">Team</Link>
        <a className="btn btn-secondary btn-sm" href={"/api/employer-export?orgId=" + org.id}>Export data</a>
      </div>
    </div>
  );
}
