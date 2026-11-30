import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Executive overview", robots: { index: false } };
export const dynamic = "force-dynamic";

const LENSES: Record<string, { label: string; focus: string }> = {
  ceo: { label: "CEO", focus: "Growth, hiring and platform adoption" },
  cfo: { label: "CFO", focus: "Collected revenue, outstanding invoices and subscriptions" },
  coo: { label: "COO", focus: "Support backlog, SLA pressure and workflow reliability" },
  cto: { label: "CTO", focus: "Database health, automation runs and service status" },
};

export default async function ExecutivePage({ searchParams }: { searchParams: Promise<{ lens?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login?next=/admin/executive");
  const { lens = "ceo" } = await searchParams;
  const token = session.token;
  const [funnel, users, revenue, support, db, jobs, universities, employers, workflows] = await Promise.all([
    apiGetSafe<any>("/admin/analytics/funnel", { total: 0, counts: {}, conversion: {}, stages: [] }, { token }),
    apiGetSafe<any>("/admin/stats", { totals: {}, kinds: [] }, { token }),
    apiGetSafe<any>("/billing/admin/revenue", { revenue: [], subscriptions: {} }, { token }),
    apiGetSafe<any>("/admin/support/analytics", { total: 0, open: 0, overdue: 0, escalated: 0, csat: null }, { token }),
    apiGetSafe<any>("/admin/db/stats", { locksWaiting: 0, slowQueries: [], largestTables: [] }, { token }),
    apiGetSafe<any>("/search/jobs?limit=1", { total: 0 }, { token }),
    apiGetSafe<any>("/universities?limit=1", { total: 0 }, { token }),
    apiGetSafe<any>("/employers?limit=1", { total: 0 }, { token }),
    apiGetSafe<any>("/admin/automation/runs", { runs: [] }, { token }),
  ]);
  const lensMeta = LENSES[lens] ?? LENSES.ceo;
  const revenueRows = revenue.revenue ?? [];
  const collected = revenueRows.map((row: any) => row.currency + " " + Number(row.collected ?? 0).toLocaleString()).join(" · ") || "No collections yet";
  const maxStage = Math.max(1, ...(funnel.stages ?? []).map((stage: any) => stage.cumulative));
  return (
    <div className="container-page max-w-6xl py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Executive</p>
          <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Platform overview</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>{lensMeta.label} lens · {lensMeta.focus}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {Object.entries(LENSES).map(([key, value]) => <Link key={key} href={"/admin/executive?lens=" + key} className={"btn btn-sm " + (key === lens ? "btn-primary" : "btn-secondary")}>{value.label}</Link>)}
        </div>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Users", Number(users.totals?.total ?? 0).toLocaleString()],
          ["Employers", Number(employers.total ?? employers.organisations?.length ?? 0).toLocaleString()],
          ["Live jobs", Number(jobs.total ?? 0).toLocaleString()],
          ["Hires", Number(funnel.counts?.hired ?? 0).toLocaleString()],
        ].map(([label, value]) => <div key={String(label)} className="card p-5"><p className="text-xs uppercase" style={{ color: "var(--text-muted)" }}>{label}</p><p className="mt-1 text-2xl font-semibold" style={{ color: "var(--text-primary)" }}>{value}</p></div>)}
      </div>

      <section className="card mt-5 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Platform hiring funnel</h2><Link href="/admin/analytics/funnel" className="hidden" aria-hidden>funnel</Link><span className="text-xs" style={{ color: "var(--text-muted)" }}>{funnel.total} applications · {funnel.conversion?.overallHireRate ?? 0}% hired</span></div>
        <ol className="mt-3 grid gap-2 sm:grid-cols-6">
          {(funnel.stages ?? []).map((stage: any) => (
            <li key={stage.stage} className="rounded border p-3" style={{ borderColor: "var(--border)" }}>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>{stage.label}</p>
              <p className="mt-1 text-lg font-semibold" style={{ color: "var(--text-primary)" }}>{stage.cumulative}</p>
              <div className="mt-2 h-1.5 overflow-hidden rounded" style={{ background: "var(--surface-secondary)" }}><div className="h-full" style={{ width: Math.round((stage.cumulative / maxStage) * 100) + "%", background: "var(--color-primary)" }} /></div>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-xs" style={{ color: "var(--text-muted)" }}>Applied → screening {funnel.conversion?.submittedToScreening ?? 0}% · Screening → shortlist {funnel.conversion?.screeningToShortlist ?? 0}% · Shortlist → interview {funnel.conversion?.shortlistToInterview ?? 0}% · Interview → offer {funnel.conversion?.interviewToOffer ?? 0}% · Offer → hire {funnel.conversion?.offerToHire ?? 0}%</p>
      </section>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Revenue</h2>
          <p className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>Collected: {collected}</p>
          <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>{revenue.subscriptions?.active ?? 0} active subscriptions · {revenue.subscriptions?.total ?? 0} total</p>
          <table className="table-base mt-3"><thead><tr><th>Currency</th><th>Paid</th><th>Collected</th><th>Outstanding</th></tr></thead><tbody>{revenueRows.map((row: any) => <tr key={row.currency}><td>{row.currency}</td><td>{row.paid}</td><td>{Number(row.collected ?? 0).toLocaleString()}</td><td>{Number(row.outstanding ?? 0).toLocaleString()}</td></tr>)}</tbody></table>
          <Link href="/admin/pricing" className="link mt-3 inline-block text-xs">Pricing and plans</Link>
        </section>

        <section className="card p-5">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Support & operations</h2>
          <div className="mt-3 grid grid-cols-2 gap-2 text-sm" style={{ color: "var(--text-secondary)" }}>
            <p>Open tickets: <strong>{support.open ?? 0}</strong></p><p>Overdue: <strong>{support.overdue ?? 0}</strong></p>
            <p>Escalated: <strong>{support.escalated ?? 0}</strong></p><p>CSAT: <strong>{support.csat ?? "—"}</strong></p>
            <p>DB locks waiting: <strong>{db.locksWaiting ?? 0}</strong></p><p>Workflow runs: <strong>{workflows.runs?.length ?? 0}</strong></p>
          </div>
          <div className="mt-3 flex flex-wrap gap-2"><Link href="/admin/support" className="btn btn-secondary btn-sm">Support</Link><Link href="/admin/security" className="btn btn-secondary btn-sm">Security</Link><Link href="/admin/partners" className="btn btn-secondary btn-sm">Partners</Link><Link href="/admin/seo" className="btn btn-secondary btn-sm">SEO</Link><Link href="/admin/universities" className="btn btn-secondary btn-sm">Universities</Link></div>
        </section>
      </div>

      <section className="card mt-5 p-5">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Accounts</h2>
        <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>{(users.kinds ?? []).map((kind: any) => kind.kind + ": " + kind.count).join(" · ") || "No account data"}</p>
        <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>{universities.total ?? universities.institutions?.length ?? 0} universities in the directory · {db.slowQueries?.length ?? 0} slow queries</p>
      </section>
    </div>
  );
}
