import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { CopyButton } from "@/components/CopyButton";
import { InviteButtons } from "./InviteButtons";
import { RedeemPanel } from "./RedeemPanel";
import { InvitePreference } from "./InvitePreference";

export const metadata: Metadata = { title: "Referrals" };
export const dynamic = "force-dynamic";

export default async function ReferralsPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/referrals");

  const [me, referrals, wallet, leaderboard, redemptions, preferences] = await Promise.all([
    apiGetSafe<any>("/referrals/me", null, { token: session.token }),
    apiGetSafe<{ referrals: any[] }>("/referrals", { referrals: [] }, { token: session.token }),
    apiGetSafe<any>("/referrals/wallet", { points: 0, ledger: [] }, { token: session.token }),
    apiGetSafe<{ leaderboard: any[] }>("/referrals/leaderboard", { leaderboard: [] }),
    apiGetSafe<{ redemptions: any[] }>("/referrals/redemptions", { redemptions: [] }, { token: session.token }),
    apiGetSafe<{ invitationsEnabled: boolean }>("/referrals/preferences", { invitationsEnabled: true }, { token: session.token }),
  ]);

  return (
    <div className="container-page py-8">
      <p className="eyebrow">Growth</p>
      <h1 className="mt-1 text-2xl font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>Invite someone, earn points</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Points vest after the referred account verifies its email. Self-referral is blocked automatically.</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-4">
        {[["Invited", me?.invited ?? 0], ["Signed up", me?.signedUp ?? 0], ["Hired", me?.completed ?? 0], ["Points", wallet?.points ?? 0]].map(([label, value]) => (
          <div key={String(label)} className="card p-5">
            <p className="text-xs font-medium uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>{label}</p>
            <p className="mt-2 text-3xl font-semibold" style={{ color: "var(--text-primary)" }}>{value}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <section className="card p-5">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Your referral link</h2>
          <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>Code <span className="font-mono">{me?.code ?? "—"}</span></p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <code className="flex-1 truncate rounded-md px-3 py-2 text-xs" style={{ background: "var(--surface-secondary)", color: "var(--text-secondary)" }}>{me?.link}</code>
            {me?.link ? <CopyButton value={me.link} label="Copy link" /> : null}
          </div>
          <div className="mt-4"><InviteButtons /></div>
          <InvitePreference initial={preferences.invitationsEnabled} />
          <div className="mt-4 flex items-center gap-4">
            <img src="/api/referral-qr" alt="QR code for your referral link" width={120} height={120} className="rounded-lg border" style={{ borderColor: "var(--border)", background: "#fff" }} />
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>Scan to open your invitation link. Print it for campus events.</p>
          </div>

          <h3 className="mt-6 text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Your invitations</h3>
          {referrals.referrals.length === 0 ? (
            <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>No invitations yet.</p>
          ) : (
            <table className="table-base mt-2">
              <thead><tr><th>Channel</th><th>Status</th><th>Points</th><th>Created</th></tr></thead>
              <tbody>
                {referrals.referrals.map((row) => (
                  <tr key={row.id}>
                    <td className="capitalize">{row.channel}</td>
                    <td><span className={row.status === "completed" ? "badge badge-success" : row.status === "signed_up" ? "badge badge-brand" : "badge"}>{row.status.replace("_", " ")}</span></td>
                    <td>{row.reward_points}</td>
                    <td>{new Date(row.created_at).toLocaleDateString("en-GB")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <aside className="space-y-4">
          <section className="card p-5">
            <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Rewards</h2>
            <div className="mt-2"><RedeemPanel balance={wallet?.points ?? 0} pending={(redemptions.redemptions ?? []).some((r) => r.status === "pending")} /></div>
            <ul className="mt-3 space-y-1 text-xs" style={{ color: "var(--text-muted)" }}>
              {(redemptions.redemptions ?? []).slice(0, 5).map((request: any) => (
                <li key={request.id} className="flex justify-between"><span>{request.points} points</span><span className={"badge " + (request.status === "approved" ? "badge-success" : request.status === "rejected" ? "badge-danger" : "")}>{request.status}</span></li>
              ))}
            </ul>
          </section>
          <section className="card p-5">
            <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Reward rules</h2>
            <ul className="mt-2 space-y-1 text-sm" style={{ color: "var(--text-secondary)" }}>
              <li>+{me?.rules?.signupPoints ?? 10} points when an invitee signs up</li>
              <li>+{me?.rules?.hirePoints ?? 100} points when an invitee is hired</li>
              <li>Rewards are reviewed before redemption</li>
            </ul>
          </section>
          <section className="card p-5">
            <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Leaderboard</h2>
            <ol className="mt-2 space-y-1 text-sm" style={{ color: "var(--text-secondary)" }}>
              {leaderboard.leaderboard.map((row) => (
                <li key={row.rank} className="flex justify-between"><span>#{row.rank}</span><span>{row.points} pts · {row.conversions} hires</span></li>
              ))}
              {leaderboard.leaderboard.length === 0 ? <li style={{ color: "var(--text-muted)" }}>No referrers yet.</li> : null}
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}
