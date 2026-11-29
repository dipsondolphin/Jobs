import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Access governance", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function GovernancePage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/admin/governance");
  const canManage = session.user.permissions.includes("admin.users") || session.user.roles.includes("super_admin");
  if (!canManage) return <div className="container-page py-16"><div className="card p-8 text-center text-sm">Administrator access required.</div></div>;
  const [roles, policies, reviews] = await Promise.all([
    apiGetSafe<{ roles: any[] }>("/admin/custom-roles", { roles: [] }, { token: session.token }),
    apiGetSafe<{ policies: any[] }>("/admin/abac-policies", { policies: [] }, { token: session.token }),
    apiGetSafe<{ reviews: any[] }>("/admin/access-reviews", { reviews: [] }, { token: session.token }),
  ]);
  return (
    <div className="container-page py-8">
      <p className="eyebrow">Administration</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Access governance</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Custom roles, ABAC policies, access reviews and impersonation controls.</p>

      <section className="card mt-5 overflow-hidden">
        <div className="border-b px-5 py-3" style={{ borderColor: "var(--border)" }}><h2 className="text-sm font-semibold">Custom roles</h2></div>
        <table className="table-base"><thead><tr><th>Name</th><th>Permissions</th><th>Created</th></tr></thead><tbody>
          {roles.roles.map((role) => <tr key={role.id}><td>{role.name}</td><td className="font-mono text-[11px]">{(role.permissions ?? []).join(", ")}</td><td>{new Date(role.created_at).toLocaleDateString("en-GB")}</td></tr>)}
        </tbody></table>
        {roles.roles.length === 0 ? <p className="p-5 text-sm" style={{ color: "var(--text-muted)" }}>No custom roles.</p> : null}
      </section>

      <section className="card mt-4 overflow-hidden">
        <div className="border-b px-5 py-3" style={{ borderColor: "var(--border)" }}><h2 className="text-sm font-semibold">ABAC policies</h2></div>
        <table className="table-base"><thead><tr><th>Name</th><th>Effect</th><th>Action</th><th>Resource</th></tr></thead><tbody>
          {policies.policies.map((policy) => <tr key={policy.id}><td>{policy.name}</td><td><span className="badge">{policy.effect}</span></td><td className="font-mono text-xs">{policy.action}</td><td className="font-mono text-xs">{policy.resource}</td></tr>)}
        </tbody></table>
        {policies.policies.length === 0 ? <p className="p-5 text-sm" style={{ color: "var(--text-muted)" }}>No policies.</p> : null}
      </section>

      <section className="card mt-4 overflow-hidden">
        <div className="border-b px-5 py-3" style={{ borderColor: "var(--border)" }}><h2 className="text-sm font-semibold">Access reviews</h2></div>
        <table className="table-base"><thead><tr><th>Name</th><th>Status</th><th>Started</th></tr></thead><tbody>
          {reviews.reviews.map((review) => <tr key={review.id}><td>{review.name}</td><td><span className="badge">{review.status}</span></td><td>{new Date(review.created_at).toLocaleDateString("en-GB")}</td></tr>)}
        </tbody></table>
        {reviews.reviews.length === 0 ? <p className="p-5 text-sm" style={{ color: "var(--text-muted)" }}>No reviews.</p> : null}
      </section>
    </div>
  );
}
