import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { ApplicationWorkspace } from "@/components/applications/ApplicationWorkspace";

export const dynamic = "force-dynamic";

export default async function ApplicationTimelinePage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login?next=/applications");
  const { id } = await params;
  const data = await apiGetSafe<any>("/applications/" + id + "/timeline", null, { token: session.token });
  if (!data?.application) notFound();
  return (
    <div className="container-page max-w-3xl py-8">
      <Link href="/applications" className="text-xs link">← All applications</Link>
      <h1 className="mt-2 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>{data.application.jobTitle}</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Current stage: <span className="badge">{data.application.stage}</span></p>
      <section className="card mt-5 p-5">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Timeline</h2>
        {data.timeline.length === 0 ? <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>Your application is under review.</p> : (
          <ol className="mt-3 space-y-3">
            {data.timeline.map((event: any, index: number) => (
              <li key={index} className="text-sm" style={{ color: "var(--text-secondary)" }}>
                <span className="font-medium" style={{ color: "var(--text-primary)" }}>{event.to_stage}</span>
                {event.reason ? " — " + event.reason : ""}
                <span className="ml-2 text-xs" style={{ color: "var(--text-muted)" }}>{new Date(event.created_at).toLocaleString("en-GB")}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
      <ApplicationWorkspace applicationId={id} />
      {data.interviews?.length ? (
        <section className="card mt-4 p-5">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Interviews</h2>
          <ul className="mt-2 space-y-2 text-sm" style={{ color: "var(--text-secondary)" }}>
            {data.interviews.map((interview: any) => <li key={interview.id}>{new Date(interview.scheduled_at).toLocaleString("en-GB")} · {interview.mode} · {interview.candidate_response}</li>)}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
