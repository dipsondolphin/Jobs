import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { SupportActions } from "@/components/admin/SupportActions";

export const metadata: Metadata = { title: "Support operations", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AdminSupportPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/admin/support");
  const token = session.token;
  const [analytics, tickets, overdue, breaches, policies] = await Promise.all([
    apiGetSafe<any>("/admin/support/analytics", { total: 0, open: 0, overdue: 0, escalated: 0, csat: null }, { token }),
    apiGetSafe<any>("/admin/support/tickets?limit=25", { tickets: [] }, { token }),
    apiGetSafe<any>("/admin/support/overdue", { tickets: [] }, { token }),
    apiGetSafe<any>("/admin/support/breaches", { breaches: [] }, { token }),
    apiGetSafe<any>("/admin/support/escalation-policies", { policies: [] }, { token }),
  ]);
  return (
    <div className="container-page max-w-5xl py-8">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><p className="eyebrow">Support</p><h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Support operations</h1><p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Live queue, SLA pressure and escalation state.</p></div>
        <div className="flex gap-2"><a href="/api/export/support" className="btn btn-secondary">Export CSV</a><Link href="/admin/executive" className="btn btn-secondary">Executive view</Link></div>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-5">
        {[["Total", analytics.total], ["Open", analytics.open], ["Overdue", analytics.overdue], ["Escalated", analytics.escalated], ["CSAT", analytics.csat ?? "—"]].map(([label, value]) => <div key={String(label)} className="card p-4"><p className="text-xs uppercase" style={{ color: "var(--text-muted)" }}>{label}</p><p className="mt-1 text-2xl font-semibold" style={{ color: "var(--text-primary)" }}>{value}</p></div>)}
      </div>
      <section className="card mt-5 overflow-hidden">
        <div className="flex items-center justify-between border-b px-5 py-3" style={{ borderColor: "var(--border)" }}><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Queue</h2><span className="text-xs" style={{ color: "var(--text-muted)" }}>{tickets.tickets.length} shown</span></div>
        <table className="table-base">
          <thead><tr><th>Subject</th><th>Priority</th><th>Status</th><th>Assigned</th><th>Escalated</th><th /></tr></thead>
          <tbody>{tickets.tickets.map((ticket: any) => (
            <tr key={ticket.id}>
              <td style={{ color: "var(--text-primary)" }}>{ticket.subject}<span className="block text-xs" style={{ color: "var(--text-muted)" }}>{ticket.category}</span></td>
              <td>{ticket.priority}</td><td>{ticket.status}</td><td>{ticket.assigned_to ?? "—"}</td><td>{ticket.escalated ? "yes" : "no"}</td>
              <td><SupportActions ticketId={ticket.id} status={ticket.status} /></td>
            </tr>
          ))}</tbody>
        </table>
      </section>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <section className="card p-5"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>SLA overdue</h2>{overdue.tickets.length === 0 ? <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>No overdue tickets.</p> : <ul className="mt-2 space-y-1 text-sm" style={{ color: "var(--text-secondary)" }}>{overdue.tickets.map((ticket: any) => <li key={ticket.id}>{ticket.subject} · {ticket.priority} · first response due {new Date(ticket.first_response_due).toLocaleString("en-GB")}</li>)}</ul>}</section>
        <section className="card p-5"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Breaches & escalation policies</h2><p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>{breaches.breaches.length} breached · {policies.policies.length} policies</p><p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>Policies drive automatic escalation; tests exercise timing separately.</p></section>
      </div>
    </div>
  );
}
