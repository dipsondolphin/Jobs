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
  return (
    <div className="container-page py-8">
      <p className="eyebrow">Administration</p>
      <h1 className="mt-1 text-2xl font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>Central settings</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>
        Validated, versioned and audited. Global values apply everywhere; country and tenant overrides are layered on top.
      </p>
      <div className="mt-6"><SettingsEditor registry={registry.registry} initial={settings} /></div>
    </div>
  );
}
