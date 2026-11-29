import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { AssessmentPlayer } from "@/components/assessments/AssessmentPlayer";

export const metadata: Metadata = { title: "My assessments", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AssessmentsPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/assessments");
  const data = await apiGetSafe<{ assessments: any[] }>("/assessments/me", { assessments: [] }, { token: session.token });
  return (
    <div className="container-page max-w-3xl py-8">
      <p className="eyebrow">Candidate</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Assessments</h1>
      {data.assessments.map((assessment) => <AssessmentPlayer key={assessment.id} assessment={assessment} />)}
      {data.assessments.length === 0 ? <p className="card mt-5 p-5 text-sm" style={{ color: "var(--text-muted)" }}>No assessments assigned.</p> : null}
    </div>
  );
}
