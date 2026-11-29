import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Compare offers", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function OffersPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/applications/offers");
  const data = await apiGetSafe<{ offers: any[] }>("/applications/me/offers", { offers: [] }, { token: session.token });
  const money = (value: number | null, currency: string | null) => value ? new Intl.NumberFormat("en", { style: "currency", currency: currency ?? "NGN", maximumFractionDigits: 0 }).format(value) : "—";
  return (
    <div className="container-page max-w-4xl py-8">
      <Link href="/applications" className="text-xs link">← Applications</Link>
      <h1 className="mt-2 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Compare offers</h1>
      <div className="card mt-5 overflow-hidden">
        <table className="table-base">
          <thead><tr><th>Role</th><th>Salary</th><th>Start</th><th>Status</th><th>Expires</th><th /></tr></thead>
          <tbody>
            {data.offers.map((offer) => (
              <tr key={offer.id}>
                <td>{offer.job_title}</td>
                <td>{money(offer.salary, offer.currency)} / {offer.period}</td>
                <td>{offer.start_date ? new Date(offer.start_date).toLocaleDateString("en-GB") : "—"}</td>
                <td><span className="badge">{offer.status}</span></td>
                <td>{offer.expires_at ? new Date(offer.expires_at).toLocaleDateString("en-GB") : "—"}</td>
                <td className="text-right"><Link className="link text-xs" href={"/applications/" + offer.application_id}>Open</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
        {data.offers.length === 0 ? <p className="p-6 text-sm" style={{ color: "var(--text-muted)" }}>No offers yet.</p> : null}
      </div>
    </div>
  );
}
