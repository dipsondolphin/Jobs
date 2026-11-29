import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { AchievementsManager } from "@/components/students/AchievementsManager";
import { PassportPrivacy } from "@/components/students/PassportPrivacy";
import { PassportActions } from "@/components/students/PassportActions";
import { AssessmentForm } from "@/components/students/AssessmentForm";

export const metadata: Metadata = { title: "Student career passport", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function StudentPassportPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/students/passport");
  const token = session.token;
  const [passport, roadmap, verification, history, reminders] = await Promise.all([
    apiGetSafe<any>("/career/passport", { passport: null, milestones: [] }, { token }),
    apiGetSafe<any>("/career/roadmap", { daysToGraduation: null, steps: [] }, { token }),
    apiGetSafe<any>("/career/verification", { verification: null }, { token }),
    apiGetSafe<{ events: any[] }>("/career/history", { events: [] }, { token }),
    apiGetSafe<{ reminders: any[] }>("/career/reminders", { reminders: [] }, { token }),
  ]);
  const days = roadmap.daysToGraduation;
  return (
    <div className="container-page max-w-3xl py-8">
      <p className="eyebrow">Students</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Career passport</h1>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><p className="text-xs" style={{ color: "var(--text-muted)" }}>Readiness</p><p className="text-2xl font-bold" style={{ color: "var(--text-primary)" }}>{passport.passport?.readiness ?? 0}%</p></div>
        <div className="card p-4"><p className="text-xs" style={{ color: "var(--text-muted)" }}>Graduation</p><p className="text-2xl font-bold" style={{ color: "var(--text-primary)" }}>{days === null ? "—" : Math.max(0, days) + " days"}</p></div>
        <div className="card p-4"><p className="text-xs" style={{ color: "var(--text-muted)" }}>Verification</p><p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{verification.verification?.status ?? "not requested"}</p></div>
      </div>
      <AchievementsManager />
      <PassportActions />
      {reminders.reminders.length > 0 ? (
        <section className="card mt-5 p-5">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Reminders</h2>
          <ul className="mt-2 space-y-1 text-sm" style={{ color: "var(--text-secondary)" }}>{reminders.reminders.map((reminder: any) => <li key={reminder.label}>{reminder.label}</li>)}</ul>
        </section>
      ) : null}
      <AssessmentForm />
      <section className="card mt-5 p-5">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Lifetime history</h2>
        <ol className="mt-3 space-y-2">
          {history.events.map((event: any) => <li key={event.id} className="text-sm" style={{ color: "var(--text-secondary)" }}>{event.title}{event.detail ? " · " + event.detail : ""} · {new Date(event.at).toLocaleDateString("en-GB")}</li>)}
          {history.events.length === 0 ? <li className="text-sm" style={{ color: "var(--text-muted)" }}>No history yet.</li> : null}
        </ol>
      </section>
      <PassportPrivacy initialVisibility={passport.passport?.visibility ?? "private"} shareToken={passport.passport?.share_token} />
      <section className="card mt-5 p-5">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Roadmap</h2>
        <ol className="mt-3 space-y-2">
          {roadmap.steps.map((step: any) => (
            <li key={step.key} className="flex items-center justify-between text-sm"><span style={{ color: "var(--text-secondary)" }}>{step.label}</span><span className="badge">{step.status}</span></li>
          ))}
        </ol>
      </section>
      <div className="mt-4 flex gap-2"><Link className="btn btn-secondary btn-sm" href="/career">Open career plan</Link><Link className="btn btn-secondary btn-sm" href="/profile">Edit profile</Link></div>
    </div>
  );
}
