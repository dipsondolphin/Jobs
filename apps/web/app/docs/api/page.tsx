import type { Metadata } from "next";
import { ApiPlayground } from "@/components/developer/ApiPlayground";

export const metadata: Metadata = { title: "API reference" };
export const revalidate = 300;

const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";

export default async function ApiDocsPage() {
  let spec: any = null;
  try { spec = await fetch(GATEWAY + "/api/v1/openapi.json", { next: { revalidate: 300 } }).then((res) => res.json()); } catch { spec = null; }
  const paths = spec?.paths ?? {};
  return (
    <div className="container-page max-w-4xl py-8">
      <p className="eyebrow">Reference</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>API reference</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>{spec?.info?.title ?? "Dexxa Jobs OS"} · version {spec?.info?.version ?? "1"} · {Object.keys(paths).length} paths. Authenticate with a bearer access token obtained from your API key.</p>
      <ApiPlayground endpoints={Object.keys(paths).filter((route) => route.startsWith("/api/")).slice(0, 200)} />
      <div className="mt-5 space-y-2">
        {Object.entries(paths).slice(0, 200).map(([route, methods]: [string, any]) => (
          <details key={route} className="card p-3">
            <summary className="cursor-pointer text-sm"><code>{route}</code> <span className="ml-2 text-xs" style={{ color: "var(--text-muted)" }}>{Object.keys(methods).join(", ").toUpperCase()}</span></summary>
            <div className="mt-2 space-y-2 text-xs" style={{ color: "var(--text-secondary)" }}>
              {Object.entries(methods).map(([method, operation]: [string, any]) => (
                <div key={method}><strong className="uppercase">{method}</strong> {operation.summary ?? ""}{operation.description ? " — " + operation.description : ""}</div>
              ))}
            </div>
          </details>
        ))}
      </div>
      <p className="mt-4 text-xs" style={{ color: "var(--text-muted)" }}>SDKs: use any HTTP client. JavaScript: <code>fetch</code>; Python: <code>requests</code>; Go: <code>net/http</code>. Errors follow RFC 9457 problem+json with a request id.</p>
    </div>
  );
}
