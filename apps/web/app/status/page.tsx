import type { Metadata } from "next";
import { apiGetSafe } from "@/lib/api";

export const metadata: Metadata = { title: "Platform status" };
export const dynamic = "force-dynamic";

export default async function StatusPage() {
  const status = await apiGetSafe<any>("/status", { status: "unknown", services: [], unavailable: [] });
  const tone = status.status === "operational" ? "var(--color-success)" : status.status === "partial_outage" ? "var(--color-warning)" : "var(--color-danger)";
  return (
    <div className="container-page py-8">
      <h1 className="text-2xl font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>Platform status</h1>
      <div className="card mt-4 flex items-center gap-3 p-5">
        <span className="h-3 w-3 rounded-full" style={{ background: tone }} aria-hidden />
        <div>
          <p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{status.status?.replace("_", " ")}</p>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>Every service is independently deployable — an outage in one never takes the platform down.</p>
        </div>
      </div>
      <div className="mt-4 card overflow-hidden">
        <table className="table-base">
          <caption className="sr-only">Service health</caption>
          <thead><tr><th>Service</th><th>Status</th><th>Latency</th><th>Version</th></tr></thead>
          <tbody>
            {status.services.map((service: any) => (
              <tr key={service.name}>
                <td className="font-medium capitalize" style={{ color: "var(--text-primary)" }}>{service.name}</td>
                <td><span className={service.status === "up" ? "badge badge-success" : "badge badge-danger"}>{service.status}</span></td>
                <td>{service.latencyMs != null ? service.latencyMs + " ms" : "—"}</td>
                <td>{service.version ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
