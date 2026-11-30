import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Advertising operations", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AdminAdsPage({ searchParams }: { searchParams: Promise<{ campaign?: string }> }) {
  const { campaign: selected } = await searchParams;
  const session = await getSession();
  if (!session) redirect("/login?next=/admin/ads");
  const [analytics, attribution] = await Promise.all([
    apiGetSafe<any>("/admin/ads/analytics", { totals: {}, campaigns: [] }, { token: session.token }),
    apiGetSafe<any>("/admin/ads/attribution", { attribution: [] }, { token: session.token }),
  ]);
  const attributed = new Map((attribution.attribution ?? []).map((row: any) => [row.source, row.applications]));
  const totalAttributed = [...attributed.values()].reduce((sum: number, count: any) => sum + Number(count), 0);
  const campaigns = selected ? analytics.campaigns.filter((campaign: any) => campaign.id === selected) : analytics.campaigns;
  return (
    <div className="container-page max-w-5xl py-8">
      <div className="flex flex-wrap items-end justify-between gap-2"><div><p className="eyebrow">Advertising</p><h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Sponsored campaign operations</h1><p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Impressions, clicks, spend and applications attributed via campaign links.</p></div><div className="flex gap-2"><a href="/api/export/ads" className="btn btn-secondary">Export CSV</a><Link href="/admin/intelligence" className="btn btn-secondary">Intelligence</Link><Link href="/admin/executive" className="btn btn-secondary">Executive</Link></div></div>
      <div className="mt-5 grid gap-3 sm:grid-cols-5">{[["Campaigns", analytics.totals.campaigns], ["Impressions", analytics.totals.impressions], ["Clicks", analytics.totals.clicks], ["Spent", "₦" + Number(analytics.totals.spent ?? 0).toLocaleString()], ["Attributed apps", totalAttributed]].map(([label, value]) => <div key={String(label)} className="card p-4"><p className="text-xs uppercase" style={{ color: "var(--text-muted)" }}>{String(label)}</p><p className="mt-1 text-2xl font-semibold" style={{ color: "var(--text-primary)" }}>{String(value)}</p></div>)}</div>
      <section className="card mt-5 overflow-hidden"><div className="border-b px-5 py-3" style={{ borderColor: "var(--border)" }}><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Campaigns</h2>{selected ? <Link href="/admin/ads" className="link text-xs">Clear filter</Link> : null}</div>
        <table className="table-base"><thead><tr><th>Campaign</th><th>Job</th><th>Impr.</th><th>Clicks</th><th>CTR</th><th>Spent</th><th>Attributed</th></tr></thead><tbody>{campaigns.map((campaign: any) => <tr key={campaign.id}><td><Link href={"/admin/ads?campaign=" + campaign.id} className="link">{campaign.name}</Link></td><td><Link href={"/jobs/" + campaign.job_id} className="link">{campaign.title}</Link></td><td>{campaign.impressions}</td><td>{campaign.clicks}</td><td>{campaign.impressions ? Math.round((campaign.clicks / campaign.impressions) * 1000) / 10 : 0}%</td><td>₦{campaign.spent.toLocaleString()}</td><td>{String(attributed.get(campaign.id) ?? 0)}</td></tr>)}</tbody></table>
      </section>
    </div>
  );
}
