import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { InlineAction } from "@/components/admin/InlineAction";
import { timeAgo } from "@/lib/format";

export const metadata: Metadata = { title: "Administration", robots: { index: false } };
export const dynamic = "force-dynamic";

const TABS = [
  { id: "overview", label: "Overview", permission: "admin.users" },
  { id: "users", label: "Users", permission: "admin.users" },
  { id: "verifications", label: "Verifications", permission: "org.verify" },
  { id: "jobs", label: "Job moderation", permission: "jobs.approve" },
  { id: "audit", label: "Audit trail", permission: "audit.read" },
];

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login?next=/admin");
  const { tab = "overview", q = "" } = await searchParams;
  const perms = session.user.permissions;
  const can = (permission: string) => perms.includes(permission) || session.user.roles.includes("super_admin");
  const visible = TABS.filter((entry) => can(entry.permission));
  if (visible.length === 0) {
    return (
      <div className="container-page py-16">
        <div className="card mx-auto max-w-lg p-8 text-center">
          <h1 className="text-lg font-semibold" style={{ color: "var(--text-primary)" }}>Administrator access required</h1>
          <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>Your account does not hold administrative permissions.</p>
          <Link href="/dashboard" className="btn btn-secondary mt-4">Back to dashboard</Link>
        </div>
      </div>
    );
  }
  const active = TABS.find((entry) => entry.id === tab && can(entry.permission))?.id ?? visible[0]!.id;
  const token = session.token;

  return (
    <div className="container-page py-8">
      <p className="eyebrow">Administration</p>
      <h1 className="mt-1 text-2xl font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>Operations console</h1>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {visible.map((entry) => (
          <Link key={entry.id} href={"/admin?tab=" + entry.id}
            className={entry.id === active ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}
            aria-current={entry.id === active ? "page" : undefined}>{entry.label}</Link>
        ))}
        <Link href="/admin/settings" className="btn btn-ghost btn-sm">Settings</Link>
      </div>

      <div className="mt-6">
        {active === "overview" ? <Overview token={token} /> : null}
        {active === "users" ? <Users token={token} q={q} /> : null}
        {active === "verifications" ? <Verifications token={token} /> : null}
        {active === "jobs" ? <Jobs token={token} /> : null}
        {active === "audit" ? <Audit token={token} /> : null}
      </div>
    </div>
  );
}

async function Overview({ token }: { token: string }) {
  const [stats, audit] = await Promise.all([
    apiGetSafe<any>("/admin/stats", { totals: {}, kinds: [] }, { token }),
    apiGetSafe<any>("/admin/audit?limit=8", { events: [] }, { token }),
  ]);
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[["Accounts", stats.totals.total], ["Active", stats.totals.active], ["Suspended", stats.totals.suspended], ["Verified", stats.totals.verified], ["New (7d)", stats.totals.new_7d]].map(([label, value]) => (
          <div key={String(label)} className="card p-5">
            <p className="text-xs font-medium uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>{label}</p>
            <p className="mt-2 text-3xl font-semibold" style={{ color: "var(--text-primary)" }}>{value ?? 0}</p>
          </div>
        ))}
      </div>
      <section className="card overflow-hidden">
        <div className="border-b px-5 py-3" style={{ borderColor: "var(--border)" }}><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Account mix</h2></div>
        <table className="table-base">
          <thead><tr><th>Kind</th><th>Count</th></tr></thead>
          <tbody>{stats.kinds.map((row: any) => <tr key={row.kind}><td className="capitalize">{row.kind}</td><td>{row.count}</td></tr>)}</tbody>
        </table>
      </section>
      <section className="card overflow-hidden">
        <div className="border-b px-5 py-3" style={{ borderColor: "var(--border)" }}><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Recent audit events</h2></div>
        <table className="table-base">
          <thead><tr><th>Action</th><th>Resource</th><th>Outcome</th><th>When</th></tr></thead>
          <tbody>{audit.events.map((event: any) => (
            <tr key={event.id}><td className="font-mono text-xs">{event.action}</td><td>{event.resource_type}</td><td>{event.outcome}</td><td>{timeAgo(event.occurred_at)}</td></tr>
          ))}</tbody>
        </table>
      </section>
    </div>
  );
}

async function Users({ token, q }: { token: string; q: string }) {
  const data = await apiGetSafe<{ users: any[] }>("/admin/users?limit=100" + (q ? "&q=" + encodeURIComponent(q) : ""), { users: [] }, { token });
  return (
    <section className="card overflow-hidden">
      <form action="/admin" method="get" className="flex gap-2 border-b p-3" style={{ borderColor: "var(--border)" }}>
        <input type="hidden" name="tab" value="users" />
        <input name="q" className="input h-9 max-w-sm text-sm" defaultValue={q} placeholder="Search name or email" aria-label="Search users" />
        <button className="btn btn-secondary btn-sm">Search</button>
      </form>
      <table className="table-base">
        <thead><tr><th>Account</th><th>Kind</th><th>Status</th><th>Verified</th><th>Joined</th><th /></tr></thead>
        <tbody>
          {data.users.map((user) => (
            <tr key={user.id}>
              <td><span className="block text-sm" style={{ color: "var(--text-primary)" }}>{user.full_name}</span><span className="text-xs" style={{ color: "var(--text-muted)" }}>{user.email}</span></td>
              <td className="capitalize">{user.kind}</td>
              <td><span className={user.status === "active" ? "badge badge-success" : "badge badge-danger"}>{user.status}</span></td>
              <td>{user.email_verified_at ? "Yes" : "No"}</td>
              <td>{timeAgo(user.created_at)}</td>
              <td className="text-right">
                {user.status === "active"
                  ? <InlineAction path={"admin/users/" + user.id + "/status"} method="PATCH" body={{ status: "suspended" }} label="Suspend" tone="danger" confirmText={"Suspend " + user.email + "?"} />
                  : <InlineAction path={"admin/users/" + user.id + "/status"} method="PATCH" body={{ status: "active" }} label="Reactivate" />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {data.users.length === 0 ? <p className="p-6 text-sm" style={{ color: "var(--text-muted)" }}>No accounts matched.</p> : null}
    </section>
  );
}

async function Verifications({ token }: { token: string }) {
  const data = await apiGetSafe<{ verifications: any[] }>("/admin/verifications?status=pending", { verifications: [] }, { token });
  return (
    <section className="card overflow-hidden">
      <div className="border-b px-5 py-3" style={{ borderColor: "var(--border)" }}><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Pending employer verifications</h2></div>
      <table className="table-base">
        <thead><tr><th>Organisation</th><th>Method</th><th>Submitted</th><th /></tr></thead>
        <tbody>
          {data.verifications.map((verification) => (
            <tr key={verification.id}>
              <td style={{ color: "var(--text-primary)" }}>{verification.organisation_name}<span className="block text-xs" style={{ color: "var(--text-muted)" }}>{verification.country} · {verification.website ?? "no website"}</span></td>
              <td className="capitalize">{verification.method.replace(/_/g, " ")}</td>
              <td>{timeAgo(verification.created_at)}</td>
              <td className="flex justify-end gap-1">
                <InlineAction path={"employers/" + verification.org_id + "/verification/decision"} body={{ approved: true }} label="Approve" tone="primary" />
                <InlineAction path={"employers/" + verification.org_id + "/verification/decision"} body={{ approved: false }} label="Reject" tone="danger" confirmText="Reject this verification?" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {data.verifications.length === 0 ? <p className="p-6 text-sm" style={{ color: "var(--text-muted)" }}>No pending verifications.</p> : null}
    </section>
  );
}

async function Jobs({ token }: { token: string }) {
  const data = await apiGetSafe<{ jobs: any[] }>("/admin/jobs?limit=100", { jobs: [] }, { token });
  return (
    <section className="card overflow-hidden">
      <div className="border-b px-5 py-3" style={{ borderColor: "var(--border)" }}><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Vacancies</h2></div>
      <table className="table-base">
        <thead><tr><th>Role</th><th>Employer</th><th>Status</th><th>Created</th><th /></tr></thead>
        <tbody>
          {data.jobs.map((job) => (
            <tr key={job.id}>
              <td style={{ color: "var(--text-primary)" }}>{job.title}</td>
              <td>{job.company_name ?? "—"}</td>
              <td><span className="badge">{job.status}</span></td>
              <td>{timeAgo(job.created_at)}</td>
              <td className="flex justify-end gap-1">
                <InlineAction path={"admin/jobs/" + job.id + "/moderate"} body={{ action: "approve" }} label="Approve" tone="primary" />
                <InlineAction path={"admin/jobs/" + job.id + "/moderate"} body={{ action: "reject", reason: "Administrator moderation" }} label="Reject" tone="danger" confirmText="Reject this vacancy?" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {data.jobs.length === 0 ? <p className="p-6 text-sm" style={{ color: "var(--text-muted)" }}>No vacancies.</p> : null}
    </section>
  );
}

async function Audit({ token }: { token: string }) {
  const data = await apiGetSafe<{ events: any[] }>("/admin/audit?limit=100", { events: [] }, { token });
  return (
    <section className="card overflow-hidden">
      <div className="border-b px-5 py-3" style={{ borderColor: "var(--border)" }}><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Audit trail</h2></div>
      <table className="table-base">
        <thead><tr><th>When</th><th>Action</th><th>Resource</th><th>Actor</th><th>Request</th></tr></thead>
        <tbody>
          {data.events.map((event) => (
            <tr key={event.id}>
              <td>{timeAgo(event.occurred_at)}</td>
              <td className="font-mono text-xs">{event.action}</td>
              <td>{event.resource_type}{event.resource_id ? " · " + String(event.resource_id).slice(-6) : ""}</td>
              <td className="font-mono text-[11px]">{event.actor_id ? String(event.actor_id).slice(-6) : "system"}</td>
              <td className="font-mono text-[11px]">{event.request_id ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {data.events.length === 0 ? <p className="p-6 text-sm" style={{ color: "var(--text-muted)" }}>No audit events yet.</p> : null}
    </section>
  );
}
