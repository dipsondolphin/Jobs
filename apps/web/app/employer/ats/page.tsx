import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { PipelineActions } from "@/components/employer/PipelineActions";
import { timeAgo } from "@/lib/format";

export const metadata: Metadata = { title: "Applicant tracking" };
export const dynamic = "force-dynamic";

export default async function AtsPage({ searchParams }: { searchParams: Promise<{ jobId?: string }> }) {
  const { jobId } = await searchParams;
  const session = await getSession();
  if (!session) redirect("/login?next=/employer/ats");

  const [applications, jobs] = await Promise.all([
    apiGetSafe<{ applications: any[] }>("/org/applications?limit=100" + (jobId ? "&jobId=" + encodeURIComponent(jobId) : ""), { applications: [] }, { token: session.token }),
    apiGetSafe<{ jobs: any[] }>("/jobs/mine", { jobs: [] }, { token: session.token }),
  ]);

  const columns = ["submitted", "screening", "shortlisted", "interview", "offer", "hired"];

  return (
    <div className="container-page py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Recruitment</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>Applicant tracking</h1>
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>{applications.applications.length} candidates · {jobs.jobs.length} vacancies</p>
        </div>
      </div>

      {applications.applications.length === 0 ? (
        <div className="card mt-6 p-8 text-center text-sm" style={{ color: "var(--text-muted)" }}>No applications yet. Publish a vacancy to start receiving candidates.</div>
      ) : (
        <div className="mt-6 grid gap-3 overflow-x-auto md:grid-cols-3 xl:grid-cols-6">
          {columns.map((column) => (
            <div key={column} className="min-w-[240px]">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>{column}</h2>
                <span className="badge">{applications.applications.filter((a) => a.status === column).length}</span>
              </div>
              <div className="space-y-2">
                {applications.applications.filter((a) => a.status === column).map((application) => (
                  <article key={application.id} className="card p-3">
                    <p className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>{application.candidate?.headline ?? "Candidate " + application.candidate_id.slice(-4)}</p>
                    <p className="text-xs" style={{ color: "var(--text-muted)" }}>{application.job_title}</p>
                    <div className="mt-2 flex items-center justify-between">
                      <StatusBadge status={application.status} />
                      <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>{timeAgo(application.created_at)}</span>
                    </div>
                    <div className="mt-2"><PipelineActions applicationId={application.id} status={application.status} /></div>
                  </article>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
