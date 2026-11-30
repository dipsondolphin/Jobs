import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { PricingCalculator } from "@/components/PricingCalculator";
import { apiGetSafe } from "@/lib/api";
import { pageMetadata } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";

export const metadata = pageMetadata({ title: "Pricing for employers, universities and partners", description: "Transparent pricing for job postings, employer branding, assessments and university partnerships.", path: "/pricing" });
export const revalidate = 300;

interface Plan { code: string; name: string; currency: string; amount: number; unit: string; tax_rate: string; version: number }

export default async function PricingPage() {
  const data = await apiGetSafe<{ plans: Plan[] }>("/billing/plans?country=NG", { plans: [] });
  const subscriptions = data.plans.filter((plan) => plan.unit === "month");
  const postings = data.plans.filter((plan) => plan.unit === "job");

  return (
    <div className="container-page py-10">
      <JsonLd data={{ "@context": "https://schema.org", "@type": "WebPage", name: "Pricing", url: "https://jobs.dexxabyte.com/pricing", description: "Transparent pricing for employers, universities and partners." }} />
      <div className="max-w-2xl">
        <p className="eyebrow">Pricing</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>Pay for hiring outcomes, not seats</h1>
        <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>
          Basic candidate accounts, job searching and ordinary applications are free — permanently. Employers pay for distribution, promotion and recruitment operations.
        </p>
      </div>

      <div className="mt-8 grid gap-4 lg:grid-cols-3">
        {subscriptions.map((plan, index) => (
          <div key={plan.code} className="card p-6" style={index === 1 ? { borderColor: "var(--brand-primary)", boxShadow: "var(--shadow-md)" } : undefined}>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>{plan.name}</h2>
              {index === 1 ? <span className="badge badge-brand">Most popular</span> : null}
            </div>
            <p className="mt-3 text-3xl font-semibold" style={{ color: "var(--text-primary)" }}>
              {new Intl.NumberFormat("en", { style: "currency", currency: plan.currency, maximumFractionDigits: 0 }).format(plan.amount)}
              <span className="text-sm font-normal" style={{ color: "var(--text-muted)" }}> /month</span>
            </p>
            <ul className="mt-4 space-y-2 text-sm" style={{ color: "var(--text-secondary)" }}>
              {[["Job postings included", true], ["Applicant tracking system", true], ["Verified employer badge", index > 0], ["Hiring analytics", index > 0], ["Priority support", index === 2]].map(([label, included]) => (
                <li key={String(label)} className="flex items-center gap-2" style={{ opacity: included ? 1 : 0.45 }}>
                  <Check size={14} style={{ color: "var(--color-success)" }} />{label}
                </li>
              ))}
            </ul>
            <Link href="/register?kind=employer" className={index === 1 ? "btn btn-primary mt-5 w-full" : "btn btn-secondary mt-5 w-full"}>Start hiring</Link>
          </div>
        ))}
        {subscriptions.length === 0 ? <p className="text-sm" style={{ color: "var(--text-muted)" }}>Subscription plans will appear here once the billing service is available.</p> : null}
      </div>

      <div className="mt-10 grid gap-6 lg:grid-cols-[1fr_420px]">
        <div className="card p-6">
          <h2 className="text-lg font-semibold" style={{ color: "var(--text-primary)" }}>Single postings</h2>
          <table className="table-base mt-3">
            <thead><tr><th>Product</th><th>Price</th><th>Tax rule</th></tr></thead>
            <tbody>
              {postings.map((plan) => (
                <tr key={plan.code}>
                  <td className="font-medium" style={{ color: "var(--text-primary)" }}>{plan.name}</td>
                  <td>{new Intl.NumberFormat("en", { style: "currency", currency: plan.currency, maximumFractionDigits: 0 }).format(plan.amount)}</td>
                  <td>{(Number(plan.tax_rate) * 100).toFixed(1)}% VAT · rule v{plan.version}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <PricingCalculator />
      </div>
    </div>
  );
}
