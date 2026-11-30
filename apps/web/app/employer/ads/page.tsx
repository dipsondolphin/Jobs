import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { AdCampaignForm } from "@/components/employer/AdCampaignForm";

export const metadata: Metadata = { title: "Sponsored campaigns", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function EmployerAdsPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/employer/ads");
  const [campaigns, jobs] = await Promise.all([
    apiGetSafe<any>("/org/ads/campaigns", { campaigns: [] }, { token: session.token }),
    apiGetSafe<any>("/jobs/mine", { jobs: [] }, { token: session.token }),
  ]);
  const published = jobs.jobs.filter((job: any) => job.status === "published");
  const totals = campaigns.campaigns.reduce((acc: any, campaign: any) => ({ impressions: acc.impressions + campaign.impressions, clicks: acc.clicks + campaign.clicks, spent: acc.spent + campaign.spent }), { impressions: 0, clicks: 0, spent: 0 });
  return (
    <div className="container-page max-w-4xl py-8">
      <div className="flex flex-wrap items-end justify-between gap-2"><div><p className="eyebrow">Employer</p><h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Sponsored campaigns</h1><p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Promote published roles on the jobs directory. Impressions, clicks and spend are tracked.</p></div><Link href="/employer" className="btn btn-secondary">Workspace</Link></div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">{[["Impressions", totals.impressions], ["Clicks", totals.clicks], ["Spent", "₦" + totals.spent.toLocaleString()]].map(([label, value]) => <div key={String(label)} className="card p-4"><p className="text-xs uppercase" style={{ color: "var(--text-muted)" }}>{String(label)}</p><p className="mt-1 text-2xl font-semibold" style={{ color: "var(--text-primary)" }}>{String(value)}</p></div>)}</div>
      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_320px]">
        <section className="card overflow-hidden"><div className="border-b px-5 py-3" style={{ borderColor: "var(--border)" }}><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Campaigns</h2></div>
          <table className="table-base"><thead><tr><th>Name</th><th>Status</th><th>Impr.</th><th>Clicks</th><th>CTR</th><th>Spent</th></tr></thead><tbody>{campaigns.campaigns.map((campaign: any) => <tr key={campaign.id}><td style={{ color: "var(--text-primary)" }}>{campaign.name}</td><td>{campaign.status}</td><td>{campaign.impressions}</td><td>{campaign.clicks}</td><td>{campaign.impressions ? Math.round((campaign.clicks / campaign.impressions) * 1000) / 10 : 0}%</td><td>₦{campaign.spent.toLocaleString()}</td></tr>)}</tbody></table>
        </section>
        <AdCampaignForm jobs={published} />
      </div>
    </div>
  );
}
