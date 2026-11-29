import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { PricingRulesManager } from "@/components/admin/PricingRulesManager";

export const metadata: Metadata = { title: "Pricing rules", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AdminPricingPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/admin/pricing");
  return (
    <div className="container-page max-w-5xl py-8">
      <p className="eyebrow">Admin</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Pricing rules</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Create drafts, approve or reject, and roll back versions.</p>
      <PricingRulesManager />
    </div>
  );
}
