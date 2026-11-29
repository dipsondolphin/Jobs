"use client";
import { useState } from "react";
const QUESTIONS = ["I can describe my strengths clearly", "I have a CV ready for applications", "I have project or internship evidence", "I know the roles I am targeting", "I am confident in interviews"];
export function AssessmentForm() {
  const [answers, setAnswers] = useState<number[]>(Array(5).fill(3));
  const [score, setScore] = useState<number | null>(null);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/student/assessments", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answers }) });
    const data = await res.json().catch(() => ({}));
    if (res.ok) setScore(data.score);
  }
  return (
    <section className="card mt-5 p-5">
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Readiness self-assessment</h2>
      <form onSubmit={submit} className="mt-3 space-y-2">
        {QUESTIONS.map((question, index) => (
          <label key={question} className="flex items-center justify-between gap-2 text-sm" style={{ color: "var(--text-secondary)" }}>
            {question}
            <select className="input w-20" value={answers[index]} onChange={(event) => setAnswers(answers.map((value, i) => i === index ? Number(event.target.value) : value))} aria-label={question}>
              {[1,2,3,4,5].map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        ))}
        <button className="btn btn-primary btn-sm" type="submit">Calculate score</button>
        {score !== null ? <span className="ml-2 text-sm" style={{ color: "var(--text-primary)" }}>Score: {score}%</span> : null}
      </form>
    </section>
  );
}
