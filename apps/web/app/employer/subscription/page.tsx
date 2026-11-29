import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { SubscriptionManager } from "@/components/employer/SubscriptionManager";

export const metadata: Metadata = { title: "Subscription", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function SubscriptionPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/employer/subscription");
  const [current, plans, entitlements] = await Promise.all([
    apiGetSafe<{ subscription: any }>("/billing/subscriptions/me", { subscription: null }, { token: session.token }),
    apiGetSafe<{ plans: any[] }>("/billing/plans?country=NG", { plans: [] }),
    apiGetSafe<{ entitlements: any }>("/billing/entitlements", { entitlements: {} }, { token: session.token }),
  ]);
  return (
    <div className="container-page max-w-3xl py-8">
      <p className="eyebrow">Employer</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Subscription</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Job posts: {entitlements.entitlements?.jobPosts ?? "—"} · seats: {entitlements.entitlements?.seats ?? "—"} · analytics: {String(entitlements.entitlements?.analytics ?? "—")}</p>
      <SubscriptionManager subscription={current.subscription} plans={plans.plans} />
      <p className="mt-4 text-xs" style={{ color: "var(--text-muted)" }}>Payments are processed by the configured billing provider; invoices appear in your billing history.</p>
    </div>
  );
}
