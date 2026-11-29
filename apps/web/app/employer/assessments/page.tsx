import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { AssessmentBuilder } from "@/components/employer/AssessmentBuilder";

export const metadata: Metadata = { title: "Assessments", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function EmployerAssessmentsPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/employer/assessments");
  const [templates, attempts] = await Promise.all([
    apiGetSafe<{ templates: any[] }>("/org/assessment-templates", { templates: [] }, { token: session.token }),
    apiGetSafe<{ attempts: any[] }>("/org/assessment-attempts", { attempts: [] }, { token: session.token }),
  ]);
  return (
    <div className="container-page max-w-3xl py-8">
      <p className="eyebrow">Employer</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Assessments</h1>
      <AssessmentBuilder templates={templates.templates} />
      <section className="card mt-5 overflow-hidden">
        <table className="table-base">
          <caption className="sr-only">Assessment attempts</caption>
          <thead><tr><th>Candidate</th><th>Assessment</th><th>Status</th><th>Score</th></tr></thead>
          <tbody>{attempts.attempts.map((attempt) => <tr key={attempt.id}><td>{attempt.candidate_id}</td><td>{attempt.title}</td><td>{attempt.status}</td><td>{attempt.score ?? "—"}</td></tr>)}</tbody>
        </table>
      </section>
    </div>
  );
}
