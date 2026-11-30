import type { Metadata } from "next";
import Link from "next/link";
import { apiGetSafe } from "@/lib/api";
import { pageMetadata, breadcrumbJsonLd } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";

export const metadata = pageMetadata({ title: "Career fairs, webinars and campus events", description: "Upcoming hiring events, campus fairs and webinars. Meet verified employers and register free.", path: "/events" });

export default async function EventsPage() {
  const data = await apiGetSafe<{ events: any[] }>("/events", { events: [] });
  return (
    <div className="container-page max-w-4xl py-10">
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Career events", path: "/events" }])} />
      <p className="eyebrow">Events</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Career fairs and webinars</h1>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {data.events.map((event) => (
          <Link key={event.id} href={"/events/" + event.slug} className="card block p-5 hover:opacity-90">
            <p className="text-xs uppercase" style={{ color: "var(--text-muted)" }}>{event.type.replace("_", " ")}</p>
            <h2 className="mt-1 text-base font-semibold" style={{ color: "var(--text-primary)" }}>{event.title}</h2>
            <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>{new Date(event.starts_at).toLocaleString("en-GB")}{event.location ? " · " + event.location : ""}</p>
          </Link>
        ))}
        {data.events.length === 0 ? <p className="card p-5 text-sm" style={{ color: "var(--text-muted)" }}>No upcoming events.</p> : null}
      </div>
    </div>
  );
}
