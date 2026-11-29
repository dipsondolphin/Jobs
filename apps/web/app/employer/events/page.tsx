import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { EventForm } from "@/components/employer/EventForm";
import { EventProgramme } from "@/components/employer/EventProgramme";

export const metadata: Metadata = { title: "Events", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function EmployerEventsPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/employer/events");
  const data = await apiGetSafe<{ events: any[] }>("/org/events", { events: [] }, { token: session.token });
  return (
    <div className="container-page max-w-3xl py-8">
      <p className="eyebrow">Employer</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Events</h1>
      <EventForm />
      <section className="card mt-5 p-5">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Published events</h2>
        <ul className="mt-2 space-y-1 text-sm" style={{ color: "var(--text-secondary)" }}>{data.events.map((event) => <li key={event.id}><div>{event.title} · {new Date(event.starts_at).toLocaleDateString("en-GB")} · {event.status}</div><EventProgramme eventId={event.id} /></li>)}</ul>
      </section>
    </div>
  );
}
