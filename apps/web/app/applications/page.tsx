import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "My applications", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function ApplicationsPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/applications");
  const data = await apiGetSafe<{ applications: any[] }>("/applications/me", { applications: [] }, { token: session.token });
  return (
    <div className="container-page max-w-4xl py-8">
      <div className="flex items-center justify-between">
        <div><p className="eyebrow">Candidate</p><h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>My applications</h1></div>
        <div className="flex gap-2"><a className="btn btn-secondary btn-sm" href="/api/applications/export">Export CSV</a><Link className="btn btn-secondary btn-sm" href="/applications/offers">Offers</Link><Link className="btn btn-secondary btn-sm" href="/applications/external">External</Link></div>
      </div>
      <div className="mt-5 space-y-3">
        {data.applications.map((application) => (
          <Link key={application.id} href={"/applications/" + application.id} className="card flex items-center justify-between p-4 hover:opacity-90">
            <div>
              <p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{application.job_title}</p>
              <p className="mt-0.5 text-xs" style={{ color: "var(--text-muted)" }}>Updated {new Date(application.updated_at).toLocaleDateString("en-GB")}</p>
            </div>
            <span className="badge">{application.stage}</span>
          </Link>
        ))}
        {data.applications.length === 0 ? <div className="card p-6 text-sm" style={{ color: "var(--text-muted)" }}>No applications yet. <Link className="link" href="/jobs">Browse jobs</Link>.</div> : null}
      </div>
    </div>
  );
}
