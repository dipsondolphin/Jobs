import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Interview calendar", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function CalendarPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/dashboard/calendar");
  const data = await apiGetSafe<{ interviews: any[] }>("/interviews/me", { interviews: [] }, { token: session.token });
  const groups = new Map<string, any[]>();
  for (const interview of data.interviews) {
    const day = new Date(interview.scheduled_at).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    groups.set(day, [...(groups.get(day) ?? []), interview]);
  }
  return (
    <div className="container-page max-w-3xl py-8">
      <Link href="/dashboard" className="text-xs link">← Dashboard</Link>
      <h1 className="mt-2 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Interview calendar</h1>
      {data.interviews.length === 0 ? <p className="card mt-5 p-5 text-sm" style={{ color: "var(--text-muted)" }}>No interviews scheduled.</p> : (
        <div className="mt-5 space-y-4">
          {[...groups.entries()].map(([day, interviews]) => (
            <section key={day} className="card p-4">
              <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{day}</h2>
              {interviews.map((interview) => (
                <div key={interview.id} className="mt-2 flex items-center justify-between text-sm">
                  <span style={{ color: "var(--text-secondary)" }}>{new Date(interview.scheduled_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} · {interview.job_title}</span>
                  <span className="flex items-center gap-2">{interview.meeting_url ? <a className="link text-xs" href={interview.meeting_url} target="_blank" rel="noreferrer">Join</a> : null}<a className="link text-xs" href={"/api/interview-ics/" + interview.id}>Add to calendar</a></span>
                </div>
              ))}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
