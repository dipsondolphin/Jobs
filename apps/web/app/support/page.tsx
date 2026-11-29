import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { SupportForm } from "@/components/support/SupportForm";

export const metadata: Metadata = { title: "Support" };
export const dynamic = "force-dynamic";

export default async function SupportPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/support");
  const data = await apiGetSafe<{ tickets: any[] }>("/support/tickets", { tickets: [] }, { token: session.token });
  return (
    <div className="container-page max-w-2xl py-8">
      <p className="eyebrow">Help</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Support</h1>
      <SupportForm />
      <section className="card mt-5 p-5">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>My tickets</h2>
        <ul className="mt-2 space-y-1 text-sm" style={{ color: "var(--text-secondary)" }}>
          {data.tickets.map((ticket) => <li key={ticket.id}>{ticket.subject} · {ticket.status} · {ticket.messages} messages</li>)}
          {data.tickets.length === 0 ? <li style={{ color: "var(--text-muted)" }}>No tickets yet.</li> : null}
        </ul>
      </section>
    </div>
  );
}
