"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

interface Question { id: string; prompt: string; type: string; options: string[] }
export function AssessmentPlayer({ assessment }: { assessment: any }) {
  const router = useRouter();
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [result, setResult] = useState("");
  async function start() {
    const res = await fetch("/api/assessments/" + assessment.id + "/start", { method: "POST" });
    const data = await res.json().catch(() => ({}));
    if (res.ok) setQuestions(data.questions ?? []);
    else setResult(data.detail ?? "Could not start.");
  }
  async function submit() {
    const res = await fetch("/api/assessments/" + assessment.id + "/submit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answers }) });
    const data = await res.json().catch(() => ({}));
    setResult(res.ok ? "Score: " + data.score + "% — " + (data.passed ? "passed" : "not passed") : data.detail ?? "Could not submit.");
    if (res.ok) router.refresh();
  }
  function setAnswer(id: string, value: any) { setAnswers({ ...answers, [id]: value }); }
  return (
    <article className="card mt-4 p-5">
      <div className="flex items-center justify-between"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{assessment.title}</h2><span className="badge">{assessment.status}{assessment.score !== null ? " · " + assessment.score + "%" : ""}</span></div>
      <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>{assessment.duration_minutes} minutes · pass {assessment.pass_score}%</p>
      {questions.length === 0 ? <button className="btn btn-primary btn-sm mt-3" type="button" onClick={start} disabled={assessment.status === "completed"}>Start assessment</button> : (
        <div className="mt-3 space-y-3">
          {questions.map((question) => (
            <div key={question.id}>
              <p className="text-sm" style={{ color: "var(--text-primary)" }}>{question.prompt}</p>
              <div className="mt-1 flex flex-wrap gap-2">
                {question.options.map((option) => (
                  <label key={option} className="flex items-center gap-1 text-sm" style={{ color: "var(--text-secondary)" }}>
                    <input type={question.type === "multiple" ? "checkbox" : "radio"} name={question.id} onChange={() => setAnswer(question.id, option)} /> {option}
                  </label>
                ))}
              </div>
            </div>
          ))}
          <button className="btn btn-primary btn-sm" type="button" onClick={submit}>Submit</button>
        </div>
      )}
      {result ? <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>{result}</p> : null}
    </article>
  );
}
