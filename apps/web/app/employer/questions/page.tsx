import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { AnswerForm } from "@/components/employer/AnswerForm";

export const metadata: Metadata = { title: "Candidate questions", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function EmployerQuestionsPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/employer/questions");
  const data = await apiGetSafe<{ questions: any[] }>("/org/questions", { questions: [] }, { token: session.token });
  return (
    <div className="container-page max-w-3xl py-8">
      <p className="eyebrow">Employer</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Candidate questions</h1>
      <div className="mt-5 space-y-3">
        {data.questions.map((question) => (
          <div key={question.id} className="card p-4">
            <p className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>{question.question}</p>
            <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>{question.job_title} · {new Date(question.created_at).toLocaleDateString("en-GB")}</p>
            {question.answer ? <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>{question.answer}</p> : <AnswerForm jobId={question.job_id} questionId={question.id} />}
          </div>
        ))}
        {data.questions.length === 0 ? <p className="card p-5 text-sm" style={{ color: "var(--text-muted)" }}>No candidate questions yet.</p> : null}
      </div>
    </div>
  );
}
