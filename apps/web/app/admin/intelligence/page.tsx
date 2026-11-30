import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Growth & intelligence", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function IntelligencePage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/admin/intelligence");
  const token = session.token;
  const base = process.env.WEB_URL ?? "http://127.0.0.1:3000";
  const [funnel, stats, referrals, content, ai, jobs, universities, sitemap] = await Promise.all([
    apiGetSafe<any>("/admin/analytics/funnel", { total: 0, counts: {}, conversion: {}, stages: [] }, { token }),
    apiGetSafe<any>("/admin/stats", { totals: {}, kinds: [] }, { token }),
    apiGetSafe<any>("/admin/referrals/analytics", { totals: {}, byProgramme: [], byChannel: [] }, { token }),
    apiGetSafe<any>("/admin/content/analytics", { total: 0, published: 0, scheduled: 0 }, { token }),
    apiGetSafe<any>("/admin/ai/usage", { totals: { requests: 0, tokens: 0, cost: 0 }, byProvider: [], byPrompt: [] }, { token }),
    apiGetSafe<any>("/search/jobs?limit=1", { total: 0 }, { token }),
    apiGetSafe<any>("/universities?limit=1", { total: 0 }, { token }),
    fetch(base + "/sitemap.xml", { cache: "no-store" }).then(async (res) => ({ ok: res.ok, text: await res.text() })).catch(() => ({ ok: false, text: "" })),
  ]);
  const sitemapUrls = (sitemap.text.match(/<loc>/g) ?? []).length;
  const c = funnel.conversion ?? {};
  const costLabel = "$" + Number(ai.totals?.cost ?? 0).toFixed(6);
  return (
    <div className="container-page max-w-6xl py-8">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><p className="eyebrow">Growth &amp; intelligence</p><h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Marketing, product and AI</h1><p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Acquisition, activation and usage from live platform records.</p></div>
        <div className="flex flex-wrap gap-2"><Link href="/admin/partners" className="btn btn-secondary btn-sm">Partners</Link><Link href="/admin/seo" className="btn btn-secondary btn-sm">SEO</Link><Link href="/admin/executive" className="btn btn-secondary btn-sm">Executive</Link></div>
      </div>

      <section className="card mt-5 p-5">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Marketing / acquisition</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          {[["Invited", referrals.totals?.invited ?? 0], ["Referrers", referrals.totals?.referrers ?? 0], ["Viral coefficient", referrals.totals?.viralCoefficient ?? 0], ["Published content", content.published ?? 0]].map(([label, value]) => <div key={String(label)} className="rounded border p-3" style={{ borderColor: "var(--border)" }}><p className="text-xs uppercase" style={{ color: "var(--text-muted)" }}>{label}</p><p className="mt-1 text-xl font-semibold" style={{ color: "var(--text-primary)" }}>{value}</p></div>)}
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-xs" style={{ color: "var(--text-muted)" }}>
          <span>Sitemap: {sitemapUrls} URLs</span>
          <span>Jobs indexed: {jobs.total ?? 0}</span>
          <span>Universities: {universities.total ?? universities.institutions?.length ?? 0}</span>
          {referrals.byChannel?.map((channel: any) => <span key={channel.channel}>{channel.channel}: {channel.invited}</span>)}
        </div>
      </section>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Product activation</h2>
          <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>{funnel.total} applications · {c.overallHireRate ?? 0}% hire rate</p>
          <ol className="mt-3 space-y-2">{funnel.stages.map((stage: any) => <li key={stage.stage} className="flex items-center justify-between text-sm" style={{ color: "var(--text-secondary)" }}><span>{stage.label}</span><strong style={{ color: "var(--text-primary)" }}>{stage.cumulative}</strong></li>)}</ol>
          <p className="mt-3 text-xs" style={{ color: "var(--text-muted)" }}>Applied → screening {c.submittedToScreening ?? 0}% · screening → shortlist {c.screeningToShortlist ?? 0}% · shortlist → interview {c.shortlistToInterview ?? 0}% · offer → hire {c.offerToHire ?? 0}%</p>
          <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>Accounts: {(stats.kinds ?? []).map((kind: any) => kind.kind + " " + kind.count).join(" · ")}</p>
        </section>

        <section className="card p-5">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>AI usage</h2>
          <p className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>{ai.totals?.requests ?? 0} requests · {ai.totals?.tokens ?? 0} tokens · {costLabel}</p>
          <table className="table-base mt-3"><thead><tr><th>Provider</th><th>Requests</th><th>Tokens</th></tr></thead><tbody>{(ai.byProvider ?? []).map((row: any) => <tr key={row.provider}><td>{row.provider}</td><td>{row.requests}</td><td>{row.tokens}</td></tr>)}</tbody></table>
          <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>Top prompts: {(ai.byPrompt ?? []).map((row: any) => row.prompt_key + " (" + row.requests + ")").join(" · ") || "none"}</p>
        </section>
      </div>

      <section className="card mt-5 p-5">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Advertising</h2>
        <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>No ad-spend, impression or click data is recorded yet. The only tracked campaign records are referral campaigns.</p>
        <Link href="/admin/partners" className="link mt-2 inline-block text-xs">Review referral campaigns</Link>
      </section>
    </div>
  );
}
