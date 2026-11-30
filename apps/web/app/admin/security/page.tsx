import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { SecurityActions } from "@/components/admin/SecurityActions";

export const metadata: Metadata = { title: "Security & compliance", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AdminSecurityPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/admin/security");
  const token = session.token;
  const [incidents, dsar, reviews, audit, duplicates, stats] = await Promise.all([
    apiGetSafe<any>("/admin/incidents", { incidents: [] }, { token }),
    apiGetSafe<any>("/admin/dsar", { requests: [] }, { token }),
    apiGetSafe<any>("/admin/access-reviews", { reviews: [] }, { token }),
    apiGetSafe<any>("/admin/audit?limit=10", { events: [] }, { token }),
    apiGetSafe<any>("/admin/users/duplicates", { groups: [] }, { token }),
    apiGetSafe<any>("/admin/stats", { totals: {} }, { token }),
  ]);
  const openIncidents = incidents.incidents.filter((incident: any) => incident.status !== "resolved");
  const openDsar = dsar.requests.filter((request: any) => request.status === "open");
  const openReviews = reviews.reviews.filter((review: any) => review.status === "open");
  return (
    <div className="container-page max-w-5xl py-8">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><p className="eyebrow">Security & compliance</p><h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Governance operations</h1><p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Incidents, data subject requests, access reviews and audit trail.</p></div>
        <div className="flex gap-2"><Link href="/admin/executive" className="btn btn-secondary">Executive</Link><Link href="/admin/governance" className="btn btn-secondary">Governance</Link></div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-5">
        {[["Open incidents", openIncidents.length], ["Open DSAR", openDsar.length], ["Access reviews", openReviews.length], ["Duplicate groups", duplicates.groups.length], ["Suspended users", stats.totals?.suspended ?? 0]].map(([label, value]) => <div key={String(label)} className="card p-4"><p className="text-xs uppercase" style={{ color: "var(--text-muted)" }}>{label}</p><p className="mt-1 text-2xl font-semibold" style={{ color: "var(--text-primary)" }}>{value}</p></div>)}
      </div>

      <section className="card mt-5 overflow-hidden">
        <div className="border-b px-5 py-3" style={{ borderColor: "var(--border)" }}><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Incidents</h2></div>
        <table className="table-base"><thead><tr><th>Incident</th><th>Severity</th><th>Status</th><th>Created</th><th>Acknowledged</th><th /></tr></thead><tbody>{incidents.incidents.slice(0, 10).map((incident: any) => <tr key={incident.id}><td style={{ color: "var(--text-primary)" }}>{incident.title}</td><td>{incident.severity}</td><td>{incident.status}</td><td>{new Date(incident.created_at).toLocaleString("en-GB")}</td><td>{incident.acknowledged_at ? new Date(incident.acknowledged_at).toLocaleString("en-GB") : "—"}</td><td><SecurityActions id={incident.id} kind="incident" status={incident.status} acknowledged={Boolean(incident.acknowledged_at)} /></td></tr>)}</tbody></table>
      </section>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <section className="card p-5"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Data subject requests</h2>{dsar.requests.length === 0 ? <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>No requests.</p> : <ul className="mt-2 space-y-2 text-sm" style={{ color: "var(--text-secondary)" }}>{dsar.requests.slice(0, 8).map((request: any) => <li key={request.id} className="flex items-center justify-between gap-2"><span>{request.type} · {request.email ?? request.user_id}</span><SecurityActions id={request.id} kind="dsar" status={request.status} /></li>)}</ul>}</section>
        <section className="card p-5"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Access reviews</h2>{reviews.reviews.length === 0 ? <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>No reviews.</p> : <ul className="mt-2 space-y-1 text-sm" style={{ color: "var(--text-secondary)" }}>{reviews.reviews.slice(0, 8).map((review: any) => <li key={review.id}>{review.name} · {review.status}</li>)}</ul>}</section>
      </div>

      <section className="card mt-5 p-5"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Recent audit events</h2><ul className="mt-2 space-y-1 text-xs" style={{ color: "var(--text-muted)" }}>{audit.events.map((event: any) => <li key={event.id}>{new Date(event.occurred_at).toLocaleString("en-GB")} · {event.action} · {event.outcome}</li>)}</ul></section>
    </div>
  );
}
