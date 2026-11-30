import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { RedemptionActions } from "@/components/admin/RedemptionActions";

export const metadata: Metadata = { title: "Partners & referrals", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AdminPartnersPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/admin/partners");
  const token = session.token;
  const [analytics, campaigns, redemptions, commissions, referrals] = await Promise.all([
    apiGetSafe<any>("/admin/referrals/analytics", { totals: {}, byProgramme: [], byChannel: [] }, { token }),
    apiGetSafe<any>("/admin/referrals/campaigns", { campaigns: [] }, { token }),
    apiGetSafe<any>("/admin/redemptions", { redemptions: [] }, { token }),
    apiGetSafe<any>("/billing/commissions", { payouts: [], totals: [] }, { token }),
    apiGetSafe<any>("/referrals", { referrals: [] }, { token }),
  ]);
  const totals = analytics.totals ?? {};
  const pending = redemptions.redemptions.filter((redemption: any) => (redemption.status ?? "pending") === "pending");
  return (
    <div className="container-page max-w-5xl py-8">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><p className="eyebrow">Partners</p><h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Referral & partner operations</h1><p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Invites, conversion, campaigns, reward redemptions and commission payouts.</p></div>
        <div className="flex gap-2"><a href="/api/export/referrals" className="btn btn-secondary">Export CSV</a><Link href="/admin/executive" className="btn btn-secondary">Executive view</Link></div>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-6">
        {[["Invited", totals.invited ?? 0], ["Referrers", totals.referrers ?? 0], ["Hired", totals.hired ?? 0], ["Conversion", (totals.conversionRate ?? 0) + "%"], ["Points", totals.points_awarded ?? 0], ["Pending rewards", pending.length]].map(([label, value]) => <div key={String(label)} className="card p-4"><p className="text-xs uppercase" style={{ color: "var(--text-muted)" }}>{label}</p><p className="mt-1 text-xl font-semibold" style={{ color: "var(--text-primary)" }}>{value}</p></div>)}
      </div>

      <section className="card mt-5 overflow-hidden">
        <div className="border-b px-5 py-3" style={{ borderColor: "var(--border)" }}><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Campaigns</h2></div>
        <table className="table-base"><thead><tr><th>Name</th><th>Programme</th><th>Active</th><th>Referrals</th><th>Starts</th></tr></thead><tbody>{campaigns.campaigns.slice(0, 12).map((campaign: any) => <tr key={campaign.id}><td style={{ color: "var(--text-primary)" }}>{campaign.name}</td><td>{campaign.programme}</td><td>{campaign.active ? "yes" : "no"}</td><td>{campaign.referrals}</td><td>{new Date(campaign.starts_at).toLocaleDateString("en-GB")}</td></tr>)}</tbody></table>
      </section>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <section className="card p-5"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Reward redemptions</h2>{redemptions.redemptions.length === 0 ? <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>No redemption requests.</p> : <ul className="mt-2 space-y-2 text-sm" style={{ color: "var(--text-secondary)" }}>{redemptions.redemptions.slice(0, 8).map((redemption: any) => <li key={redemption.id} className="flex items-center justify-between gap-2"><span>{redemption.reward ?? redemption.kind ?? "Reward"} · {redemption.points ?? 0} pts · {redemption.status}</span>{(!redemption.status || redemption.status === "pending") ? <RedemptionActions id={redemption.id} /> : null}</li>)}</ul>}</section>
        <section className="card p-5"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Commissions</h2><p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>{commissions.payouts.length} payouts · {commissions.totals.length} currency totals</p><p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>{(commissions.totals ?? []).map((total: any) => (total.currency ?? "") + " " + (total.total ?? 0)).join(" · ") || "No commission totals yet."}</p><p className="mt-3 text-xs" style={{ color: "var(--text-muted)" }}>{referrals.referrals.length} referral records · {analytics.byChannel?.length ?? 0} channels</p></section>
      </div>
    </div>
  );
}
