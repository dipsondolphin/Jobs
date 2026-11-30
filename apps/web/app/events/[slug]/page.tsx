import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { RegisterButton } from "@/components/events/RegisterButton";
import { EventFeedback } from "@/components/events/EventFeedback";
import { pageMetadata } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const data = await apiGetSafe<{ event: any; sessions: any[]; booths: any[] }>("/events/" + slug, { event: null, sessions: [], booths: [] });
  return pageMetadata({ title: data.event ? data.event.title : "Event", description: data.event?.description?.slice(0, 155) ?? "Career event details, agenda and registration.", path: "/events/" + slug, image: "/api/og/event/" + slug });
}

export default async function EventPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await apiGetSafe<{ event: any; sessions: any[]; booths: any[] }>("/events/" + slug, { event: null, sessions: [], booths: [] });
  if (!data.event) notFound();
  const event = data.event;
  return (
    <div className="container-page max-w-2xl py-10">
      <JsonLd data={{ "@context": "https://schema.org", "@type": "Event", name: event.title, description: event.description ?? undefined, startDate: event.starts_at, endDate: event.ends_at ?? undefined, eventAttendanceMode: event.virtual_url ? "https://schema.org/OnlineEventAttendanceMode" : "https://schema.org/OfflineEventAttendanceMode", location: event.virtual_url ? { "@type": "VirtualLocation", url: event.virtual_url } : { "@type": "Place", name: event.location ?? "Venue" }, organizer: { "@type": "Organization", name: "Dexxa Jobs OS" }, offers: { "@type": "Offer", price: event.price ?? 0, priceCurrency: event.currency ?? "NGN", availability: "https://schema.org/InStock" } }} />
      <p className="eyebrow">{event.type.replace("_", " ")}</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>{event.title}</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>{new Date(event.starts_at).toLocaleString("en-GB")}{event.ends_at ? " – " + new Date(event.ends_at).toLocaleTimeString("en-GB") : ""}{event.location ? " · " + event.location : ""}</p>
      {event.description ? <p className="mt-4 whitespace-pre-line text-sm" style={{ color: "var(--text-secondary)" }}>{event.description}</p> : null}
      {event.virtual_url ? <a className="link mt-2 inline-block text-sm" href={event.virtual_url} target="_blank" rel="noreferrer">Join online</a> : null}
      {(data.sessions ?? []).length > 0 ? <section className="card mt-5 p-5"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Agenda</h2><ul className="mt-2 space-y-2 text-sm" style={{ color: "var(--text-secondary)" }}>{data.sessions.map((session: any) => <li key={session.id}><strong>{new Date(session.starts_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</strong> · {session.title}{session.speaker ? " — " + session.speaker : ""}</li>)}</ul></section> : null}
      {(data.booths ?? []).length > 0 ? <section className="card mt-5 p-5"><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Exhibitors</h2><ul className="mt-2 space-y-1 text-sm" style={{ color: "var(--text-secondary)" }}>{data.booths.map((booth: any) => <li key={booth.id}>{booth.name}{booth.url ? " — " + booth.url : ""}</li>)}</ul></section> : null}
      <RegisterButton eventId={event.id} />
      <EventFeedback eventId={event.id} />
    </div>
  );
}
