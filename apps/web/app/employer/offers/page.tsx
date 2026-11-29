import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { OfferApproval } from "@/components/employer/OfferApproval";
import { OfferComposer } from "@/components/employer/OfferComposer";
import { OfferChecks } from "@/components/employer/OfferChecks";

export const metadata: Metadata = { title: "Offers", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function EmployerOffersPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/employer/offers");
  const data = await apiGetSafe<{ offers: any[] }>("/org/offers", { offers: [] }, { token: session.token });
  return (
    <div className="container-page max-w-3xl py-8">
      <p className="eyebrow">Employer</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Offers</h1>
      <OfferComposer />
      <div className="mt-5 space-y-3">
        {data.offers.map((offer) => (
          <article key={offer.id} className="card p-4">
            <div className="flex items-center justify-between"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{offer.job_title}</h2><span className="badge">{offer.status} · {offer.approval_status}</span></div>
            <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>{offer.currency} {offer.salary} / {offer.period}{offer.expires_at ? " · expires " + new Date(offer.expires_at).toLocaleDateString("en-GB") : ""}</p>
            {offer.approval_status === "pending" ? <div className="mt-2"><OfferApproval offerId={offer.id} /></div> : null}
            <OfferChecks offerId={offer.id} />
          </article>
        ))}
        {data.offers.length === 0 ? <p className="card p-5 text-sm" style={{ color: "var(--text-muted)" }}>No offers yet.</p> : null}
      </div>
    </div>
  );
}
