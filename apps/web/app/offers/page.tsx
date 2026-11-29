import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { CounterOfferForm } from "@/components/offers/CounterOfferForm";

export const metadata: Metadata = { title: "My offers", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function OffersPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/offers");
  const data = await apiGetSafe<{ offers: any[] }>("/applications/me/offers", { offers: [] }, { token: session.token });
  return (
    <div className="container-page max-w-3xl py-8">
      <p className="eyebrow">Candidate</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Offers</h1>
      <div className="mt-5 space-y-3">
        {data.offers.map((offer: any) => (
          <article key={offer.id} className="card p-4">
            <div className="flex items-center justify-between"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{offer.job_title}</h2><span className="badge">{offer.status}</span></div>
            <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>{offer.currency} {offer.salary} / {offer.period}{offer.expires_at ? " · expires " + new Date(offer.expires_at).toLocaleDateString("en-GB") : ""}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2"><Link className="btn btn-secondary btn-sm" href={"/api/offers/" + offer.id + "/contract"}>Download contract</Link><Link className="link text-xs" href={"/applications/" + offer.application_id}>View application</Link></div>
            <CounterOfferForm offerId={offer.id} />
          </article>
        ))}
        {data.offers.length === 0 ? <p className="card p-5 text-sm" style={{ color: "var(--text-muted)" }}>No offers yet.</p> : null}
      </div>
    </div>
  );
}
