import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { PublishButton } from "@/components/employer/PublishButton";
import { timeAgo } from "@/lib/format";

export const metadata: Metadata = { title: "Employer workspace" };
export const dynamic = "force-dynamic";

const PIPELINE = ["submitted", "screening", "shortlisted", "interview", "offer", "hired"];

export default async function EmployerPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/employer");

  const org = await apiGetSafe<{ organisation: any }>("/employers/me", { organisation: null }, { token: session.token });
  const [jobs, applications, pipeline, metrics, funnel] = await Promise.all([
    apiGetSafe<{ jobs: any[] }>("/jobs/mine", { jobs: [] }, { token: session.token }),
    apiGetSafe<{ applications: any[] }>("/org/applications?limit=100", { applications: [] }, { token: session.token }),
    apiGetSafe<{ stages: any[] }>("/org/pipeline/summary", { stages: [] }, { token: session.token }),
    apiGetSafe<{ metrics: any }>("/org/recruitment/metrics", { metrics: {} }, { token: session.token }),
    apiGetSafe<{ counts: Record<string, number>; total: number; conversion: Record<string, number>; stages: any[]; jobs: any[] }>("/org/analytics/funnel", { counts: {}, total: 0, conversion: {}, stages: [], jobs: [] }, { token: session.token }),
  ]);

  if (!org.organisation) {
    return (
      <div className="container-page py-16">
        <div className="card mx-auto max-w-lg p-8 text-center">
          <h1 className="text-lg font-semibold" style={{ color: "var(--text-primary)" }}>Your organisation is being provisioned</h1>
          <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>
            Organisation setup runs asynchronously through the event bus. This page refreshes automatically once provisioning completes.
          </p>
          <Link href="/employer" className="btn btn-primary mt-4">Refresh</Link>
        </div>
      </div>
    );
  }

  const counts = Object.fromEntries(pipeline.stages.map((stage) => [stage.status, stage.count]));

  return (
    <div className="container-page py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Employer workspace</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>{org.organisation.name}</h1>
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
            {org.organisation.verification_status === "verified" ? "Verified employer" : "Verification " + org.organisation.verification_status} · {org.organisation.open_jobs} live roles
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/employer/ats" className="btn btn-secondary">Open ATS</Link>
          <Link href="/employer/jobs/new" className="btn btn-primary">Post a job</Link>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Active vacancies", jobs.jobs.filter((j) => j.status === "published").length],
          ["Applications", applications.applications.length],
          ["Interviews", counts.interview ?? 0],
          ["Hires", counts.hired ?? 0],
        ].map(([label, value]) => (
          <div key={String(label)} className="card p-5">
            <p className="text-xs font-medium uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>{label}</p>
            <p className="mt-2 text-3xl font-semibold" style={{ color: "var(--text-primary)" }}>{value}</p>
          </div>
        ))}
      </div>

      <section className="card mt-6 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Hiring funnel</h2>
            <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>{funnel.total} applications across {funnel.jobs.length} roles · {funnel.conversion.overallHireRate ?? 0}% hired end-to-end</p>
          </div>
          <div className="flex gap-2">
            <Link href="/employer/ats" className="btn btn-secondary btn-sm">Review applicants</Link>
            <Link href="/employer/interviews" className="btn btn-secondary btn-sm">Interviews</Link>
            <Link href="/employer/offers" className="btn btn-primary btn-sm">Offers</Link>
          </div>
        </div>
        <ol className="mt-4 grid gap-2 sm:grid-cols-6">
          {funnel.stages.map((stage: any) => {
            const pct = funnel.total ? Math.round((stage.cumulative / funnel.total) * 100) : 0;
            return (
              <li key={stage.stage} className="rounded-lg border p-3" style={{ borderColor: "var(--border)" }}>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>{stage.label}</p>
                <p className="mt-1 text-xl font-semibold" style={{ color: "var(--text-primary)" }}>{stage.cumulative}</p>
                <div className="mt-2 h-1.5 overflow-hidden rounded" style={{ background: "var(--surface-secondary)" }}><div className="h-full" style={{ width: pct + "%", background: "var(--color-primary)" }} /></div>
                <p className="mt-1 text-[11px]" style={{ color: "var(--text-muted)" }}>{pct}% reached</p>
              </li>
            );
          })}
        </ol>
        <div className="mt-3 flex flex-wrap gap-2 text-xs" style={{ color: "var(--text-muted)" }}>
          <span>Applied → screening {funnel.conversion.submittedToScreening ?? 0}%</span>
          <span>· Screening → shortlist {funnel.conversion.screeningToShortlist ?? 0}%</span>
          <span>· Shortlist → interview {funnel.conversion.shortlistToInterview ?? 0}%</span>
          <span>· Interview → offer {funnel.conversion.interviewToOffer ?? 0}%</span>
          <span>· Offer → hire {funnel.conversion.offerToHire ?? 0}%</span>
        </div>
        {funnel.jobs.length > 0 ? (
          <table className="table-base mt-4">
            <thead><tr><th>Role</th><th>Applied</th><th>Shortlisted</th><th>Interviews</th><th>Offers</th><th>Hired</th><th /></tr></thead>
            <tbody>
              {funnel.jobs.map((row: any) => {
                const title = jobs.jobs.find((job) => job.id === row.jobId)?.title ?? row.jobId;
                return (
                  <tr key={row.jobId}>
                    <td style={{ color: "var(--text-primary)" }}>{title}</td>
                    <td>{row.total}</td>
                    <td>{row.shortlisted}</td>
                    <td>{row.interviews}</td>
                    <td>{row.offers}</td>
                    <td>{row.hires}</td>
                    <td className="text-right"><Link href={"/employer/ats?jobId=" + row.jobId} className="link text-xs">Open pipeline</Link></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="mt-4 text-sm" style={{ color: "var(--text-muted)" }}>No applications yet. <Link href="/employer/jobs/new" className="link">Post a role</Link> to start the funnel.</p>
        )}
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b px-5 py-3" style={{ borderColor: "var(--border)" }}>
            <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Vacancies</h2>
            <Link href="/employer/jobs/new" className="link text-xs">New vacancy</Link>
          </div>
          {jobs.jobs.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm" style={{ color: "var(--text-muted)" }}>No vacancies yet.</p>
              <Link href="/employer/jobs/new" className="btn btn-primary mt-3">Create your first job</Link>
            </div>
          ) : (
            <table className="table-base">
              <thead><tr><th>Role</th><th>Status</th><th>Applicants</th><th>Updated</th><th /></tr></thead>
              <tbody>
                {jobs.jobs.map((job) => (
                  <tr key={job.id}>
                    <td style={{ color: "var(--text-primary)" }}>{job.title}</td>
                    <td><StatusBadge status={job.status} /></td>
                    <td>{job.application_count}</td>
                    <td>{timeAgo(job.updated_at)}</td>
                    <td className="text-right"><PublishButton jobId={job.id} status={job.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <aside className="space-y-4">
          <section className="card p-5">
            <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Pipeline</h2>
            <ul className="mt-3 space-y-2">
              {PIPELINE.map((stage) => (
                <li key={stage} className="flex items-center justify-between text-sm">
                  <span style={{ color: "var(--text-secondary)" }} className="capitalize">{stage}</span>
                  <span className="badge">{counts[stage] ?? 0}</span>
                </li>
              ))}
            </ul>
            <Link href="/employer/ats" className="link mt-3 inline-block text-xs">Open full pipeline</Link>
          </section>
          <section className="card p-5">
            <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Recruitment intelligence</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between"><dt style={{ color: "var(--text-muted)" }}>Avg. hours to decision</dt><dd>{metrics.metrics?.avg_hours_to_decision ?? "—"}</dd></div>
              <div className="flex justify-between"><dt style={{ color: "var(--text-muted)" }}>Rejections</dt><dd>{metrics.metrics?.rejections ?? 0}</dd></div>
              <div className="flex justify-between"><dt style={{ color: "var(--text-muted)" }}>Hires</dt><dd>{metrics.metrics?.hires ?? 0}</dd></div>
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}
