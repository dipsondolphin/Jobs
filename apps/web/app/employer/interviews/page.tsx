import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { InterviewFeedbackForm } from "@/components/employer/InterviewFeedbackForm";
import { SlotForm, RescheduleForm } from "@/components/employer/InterviewTools";
import { PanelForm } from "@/components/employer/PanelForm";
import { PlanForm } from "@/components/employer/PlanForm";

export const metadata: Metadata = { title: "Interviews", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function EmployerInterviewsPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/employer/interviews");
  const [data, reminders, slots, analytics, plans] = await Promise.all([
    apiGetSafe<{ interviews: any[] }>("/org/interviews", { interviews: [] }, { token: session.token }),
    apiGetSafe<{ reminders: any[] }>("/org/interviews/reminders", { reminders: [] }, { token: session.token }),
    apiGetSafe<{ slots: any[] }>("/org/interviews/slots", { slots: [] }, { token: session.token }),
    apiGetSafe<any>("/org/interviews/analytics", { total: 0 }, { token: session.token }),
    apiGetSafe<{ plans: any[] }>("/org/interview-plans", { plans: [] }, { token: session.token }),
  ]);
  return (
    <div className="container-page max-w-3xl py-8">
      <p className="eyebrow">Employer</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Interviews</h1>
      {reminders.reminders.length > 0 ? <p className="mt-2 text-sm" style={{ color: "var(--color-warning)" }}>{reminders.reminders.length} interview(s) in the next 48 hours.</p> : null}
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><p className="text-xs" style={{ color: "var(--text-muted)" }}>Upcoming</p><p className="text-xl font-bold" style={{ color: "var(--text-primary)" }}>{analytics.upcoming ?? 0}</p></div>
        <div className="card p-4"><p className="text-xs" style={{ color: "var(--text-muted)" }}>Feedback</p><p className="text-xl font-bold" style={{ color: "var(--text-primary)" }}>{analytics.feedback ?? 0}</p></div>
        <div className="card p-4"><p className="text-xs" style={{ color: "var(--text-muted)" }}>Avg rating</p><p className="text-xl font-bold" style={{ color: "var(--text-primary)" }}>{analytics.avg_rating ?? "—"}</p></div>
      </div>
      <section className="card mt-4 p-4">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Availability</h2>
        <ul className="mt-2 space-y-1 text-sm" style={{ color: "var(--text-secondary)" }}>{slots.slots.map((slot) => <li key={slot.id}>{new Date(slot.starts_at).toLocaleString("en-GB")} – {new Date(slot.ends_at).toLocaleTimeString("en-GB")}</li>)}</ul>
        <SlotForm />
      </section>
      <section className="card mt-4 p-4">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Interview plans</h2>
        <ul className="mt-2 space-y-1 text-sm" style={{ color: "var(--text-secondary)" }}>{plans.plans.map((plan) => <li key={plan.id}>{plan.name} · {(plan.stages ?? []).join(" → ")}</li>)}</ul>
        <PlanForm />
      </section>
      <div className="mt-5 space-y-3">
        {data.interviews.map((interview) => (
          <article key={interview.id} className="card p-4">
            <div className="flex items-center justify-between"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{interview.job_title}</h2><span className="badge">{new Date(interview.scheduled_at).toLocaleString("en-GB")}</span></div>
            <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>{interview.mode} · candidate {interview.candidate_response ?? "pending"} · feedback {interview.feedback_count}</p>
            <RescheduleForm interviewId={interview.id} />
            <PanelForm interviewId={interview.id} />
            {interview.meeting_url ? <a className="link mt-1 inline-block text-xs" href={interview.meeting_url} target="_blank" rel="noreferrer">Join meeting</a> : null}
            <InterviewFeedbackForm interviewId={interview.id} />
          </article>
        ))}
        {data.interviews.length === 0 ? <p className="card p-5 text-sm" style={{ color: "var(--text-muted)" }}>No interviews scheduled.</p> : null}
      </div>
    </div>
  );
}
