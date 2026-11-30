import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "University outcomes", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function UniversityOutcomesPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login?next=/admin/universities");
  const { id } = await params;
  const data = await apiGetSafe<any>("/universities/" + id + "/funnel", { institution: null, counts: {}, conversion: {}, stages: [], cohorts: [] }, { token: session.token });
  if (!data.institution) {
    return <div className="container-page py-10"><p className="card p-5 text-sm">Institution not found or you lack access.</p></div>;
  }
  const max = Math.max(1, ...data.stages.map((stage: any) => stage.count));
  return (
    <div className="container-page max-w-4xl py-8">
      <p className="eyebrow">University outcomes</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>{data.institution.name}</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Programmes → cohorts → students → applications → shortlists → placements, computed from real student applications.</p>

      <div className="mt-5 grid gap-3 sm:grid-cols-4">
        {[["Programmes", data.counts.programmes ?? data.stages[0]?.count ?? 0], ["Cohorts", data.stages[1]?.count ?? 0], ["Students", data.counts.students ?? 0], ["Placed", data.counts.hired ?? 0]].map(([label, value]) => (
          <div key={String(label)} className="card p-5"><p className="text-xs uppercase" style={{ color: "var(--text-muted)" }}>{label}</p><p className="mt-1 text-2xl font-semibold" style={{ color: "var(--text-primary)" }}>{value}</p></div>
        ))}
      </div>

      <section className="card mt-5 p-5">
        <div className="flex items-center justify-between"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Outcome funnel</h2><Link href={"/universities/" + data.institution.slug} className="link text-xs">Public profile</Link></div>
        <ol className="mt-3 space-y-2">
          {data.stages.map((stage: any) => (
            <li key={stage.stage} className="grid grid-cols-[110px_1fr_48px] items-center gap-3 text-sm">
              <span style={{ color: "var(--text-muted)" }}>{stage.label}</span>
              <div className="h-2 overflow-hidden rounded" style={{ background: "var(--surface-secondary)" }}><div className="h-full" style={{ width: Math.round((stage.count / max) * 100) + "%", background: "var(--color-primary)" }} /></div>
              <span className="text-right" style={{ color: "var(--text-primary)" }}>{stage.count}</span>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-xs" style={{ color: "var(--text-muted)" }}>Students → applied {data.conversion.studentsToApplied ?? 0}% · applied → shortlist {data.conversion.appliedToShortlist ?? 0}% · offer → placement {data.conversion.offerToHire ?? 0}% · placement rate {data.conversion.placementRate ?? 0}%</p>
      </section>

      <section className="card mt-5 p-5">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Cohorts</h2>
        {data.cohorts.length === 0 ? <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>No cohorts yet.</p> : (
          <table className="table-base mt-3"><thead><tr><th>Cohort</th><th>Graduation</th><th>Members</th><th>Applied</th><th>Shortlisted</th><th>Placed</th><th>Invite code</th></tr></thead>
            <tbody>{data.cohorts.map((cohort: any) => <tr key={cohort.id}><td style={{ color: "var(--text-primary)" }}>{cohort.name}</td><td>{cohort.graduation_year}</td><td>{cohort.members}</td><td>{cohort.applied}</td><td>{cohort.shortlisted}</td><td>{cohort.placed}</td><td><code>{cohort.invite_code}</code></td></tr>)}</tbody>
          </table>
        )}
      </section>
    </div>
  );
}
