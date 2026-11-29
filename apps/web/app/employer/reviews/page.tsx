import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { ReviewResponseForm } from "@/components/employer/ReviewResponseForm";
import { RatingConfigForm } from "@/components/employer/RatingConfigForm";

export const metadata: Metadata = { title: "Company reviews", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function EmployerReviewsPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/employer/reviews");
  const org = await apiGetSafe<{ organisation: any }>("/employers/me", { organisation: null }, { token: session.token });
  if (!org.organisation) return <div className="container-page py-12"><p className="text-sm">Create an organisation to see reviews.</p></div>;
  const data = await apiGetSafe<{ reviews: any[] }>("/employers/" + org.organisation.id + "/reviews", { reviews: [] });
  return (
    <div className="container-page max-w-3xl py-8">
      <p className="eyebrow">Employer</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Company reviews</h1>
      <RatingConfigForm orgId={org.organisation.id} />
      <div className="mt-5 space-y-3">
        {data.reviews.map((review) => (
          <article key={review.id} className="card p-4">
            <div className="flex items-center justify-between"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{review.title}</h2><span className="badge">{review.overall_rating} / 5</span></div>
            <p className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>{review.body}</p>
            {review.employer_response ? <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>Your response: {review.employer_response}</p> : <ReviewResponseForm orgId={org.organisation.id} reviewId={review.id} />}
          </article>
        ))}
        {data.reviews.length === 0 ? <p className="card p-5 text-sm" style={{ color: "var(--text-muted)" }}>No approved reviews yet.</p> : null}
      </div>
    </div>
  );
}
