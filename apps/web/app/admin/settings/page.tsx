import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { SettingsEditor } from "./SettingsEditor";

export const metadata: Metadata = { title: "Platform settings", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/admin/settings");
  const canManage = session.user.permissions.includes("admin.config") || session.user.roles.includes("super_admin");
  if (!canManage) {
    return (
      <div className="container-page py-16">
        <div className="card mx-auto max-w-lg p-8 text-center">
          <h1 className="text-lg font-semibold" style={{ color: "var(--text-primary)" }}>Administrator access required</h1>
          <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>Your account does not hold the admin.config permission.</p>
          <Link href="/dashboard" className="btn btn-secondary mt-4">Back to dashboard</Link>
        </div>
      </div>
    );
  }
  const [registry, settings] = await Promise.all([
    apiGetSafe<{ registry: any[] }>("/settings/registry", { registry: [] }, { token: session.token }),
    apiGetSafe<{ values: Record<string, unknown>; versions: Record<string, number>; sources: Record<string, string> }>(
      "/settings", { values: {}, versions: {}, sources: {} }, { token: session.token }),
  ]);
  const [approvals, scheduled] = await Promise.all([
    apiGetSafe<{ approvals: any[] }>("/settings/approvals", { approvals: [] }, { token: session.token }),
    apiGetSafe<{ scheduled: any[] }>("/settings/schedule", { scheduled: [] }, { token: session.token }),
  ]);
  return (
    <div className="container-page py-8">
      <p className="eyebrow">Administration</p>
      <h1 className="mt-1 text-2xl font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>Central settings</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>
        Validated, versioned and audited. Global values apply everywhere; country and tenant overrides are layered on top.
      </p>
      <div className="mt-6"><SettingsEditor registry={registry.registry} initial={settings} /></div>

      <section className="card mt-6 overflow-hidden">
        <div className="flex items-center justify-between border-b px-5 py-3" style={{ borderColor: "var(--border)" }}>
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Pending approvals</h2>
          <span className="badge">{approvals.approvals.length}</span>
        </div>
        {approvals.approvals.length === 0 ? <p className="p-5 text-sm" style={{ color: "var(--text-muted)" }}>No sensitive changes awaiting approval.</p> : (
          <table className="table-base">
            <thead><tr><th>Key</th><th>Value</th><th>Requested</th><th /></tr></thead>
            <tbody>
              {approvals.approvals.map((approval) => (
                <tr key={approval.id}>
                  <td className="font-mono text-xs">{approval.key}</td>
                  <td className="font-mono text-xs">{JSON.stringify(approval.value)}</td>
                  <td>{new Date(approval.created_at).toLocaleString("en-GB")}</td>
                  <td className="text-right">
                    <span className="text-xs" style={{ color: "var(--text-muted)" }}>Review via the settings API</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card mt-4 overflow-hidden">
        <div className="flex items-center justify-between border-b px-5 py-3" style={{ borderColor: "var(--border)" }}>
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Scheduled changes</h2>
          <span className="text-xs" style={{ color: "var(--text-muted)" }}>Applied by the hourly sweep</span>
        </div>
        {scheduled.scheduled.length === 0 ? <p className="p-5 text-sm" style={{ color: "var(--text-muted)" }}>No scheduled changes.</p> : (
          <table className="table-base">
            <thead><tr><th>Key</th><th>Effective</th><th>Status</th></tr></thead>
            <tbody>
              {scheduled.scheduled.map((row) => (
                <tr key={row.id}>
                  <td className="font-mono text-xs">{row.key}</td>
                  <td>{new Date(row.effective_from).toLocaleString("en-GB")}</td>
                  <td><span className="badge">{row.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
