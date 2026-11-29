import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { SubscriptionManager } from "@/components/employer/SubscriptionManager";
import { AddonManager } from "@/components/employer/AddonManager";

export const metadata: Metadata = { title: "Subscription", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function SubscriptionPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/employer/subscription");
  const [current, plans, entitlements, invoices, summary] = await Promise.all([
    apiGetSafe<{ subscription: any }>("/billing/subscriptions/me", { subscription: null }, { token: session.token }),
    apiGetSafe<{ plans: any[] }>("/billing/plans?country=NG", { plans: [] }),
    apiGetSafe<{ entitlements: any }>("/billing/entitlements", { entitlements: {} }, { token: session.token }),
    apiGetSafe<{ invoices: any[] }>("/billing/invoices", { invoices: [] }, { token: session.token }),
    apiGetSafe<any>("/billing/subscriptions/summary", {}, { token: session.token }),
  ]);
  return (
    <div className="container-page max-w-3xl py-8">
      <p className="eyebrow">Employer</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Subscription</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Job posts: {entitlements.entitlements?.jobPosts ?? "—"} · seats: {entitlements.entitlements?.seats ?? "—"} · analytics: {String(entitlements.entitlements?.analytics ?? "—")}</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-4">
        <div className="card p-4"><p className="text-xs" style={{ color: "var(--text-muted)" }}>Active</p><p className="text-xl font-bold" style={{ color: "var(--text-primary)" }}>{summary.active ?? 0}</p></div>
        <div className="card p-4"><p className="text-xs" style={{ color: "var(--text-muted)" }}>Trialing</p><p className="text-xl font-bold" style={{ color: "var(--text-primary)" }}>{summary.trialing ?? 0}</p></div>
        <div className="card p-4"><p className="text-xs" style={{ color: "var(--text-muted)" }}>Past due</p><p className="text-xl font-bold" style={{ color: "var(--text-primary)" }}>{summary.past_due ?? 0}</p></div>
        <div className="card p-4"><p className="text-xs" style={{ color: "var(--text-muted)" }}>MRR</p><p className="text-xl font-bold" style={{ color: "var(--text-primary)" }}>{summary.mrr ?? 0}</p></div>
      </div>
      <SubscriptionManager subscription={current.subscription} plans={plans.plans} />
      <AddonManager subscriptionId={current.subscription?.id ?? ""} />
      <p className="mt-4 text-xs" style={{ color: "var(--text-muted)" }}>Payments are processed by the configured billing provider; invoices appear in your billing history.</p>
    </div>
  );
}
