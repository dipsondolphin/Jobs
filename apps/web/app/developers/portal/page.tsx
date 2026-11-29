import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { ApiKeyManager } from "@/components/developer/ApiKeyManager";
import { OAuthClientManager } from "@/components/developer/OAuthClientManager";
import { AccessLog } from "@/components/developer/AccessLog";

export const metadata: Metadata = { title: "Developer portal", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function DeveloperPortalPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/developers/portal");
  return (
    <div className="container-page max-w-3xl py-8">
      <p className="eyebrow">Developers</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Developer portal</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Create API keys, exchange them for short-lived access tokens, and browse the API reference.</p>
      <div className="mt-3 flex gap-2"><Link className="btn btn-secondary btn-sm" href="/docs/api">API reference</Link><Link className="btn btn-secondary btn-sm" href="/status">Status</Link></div>
      <ApiKeyManager />
      <OAuthClientManager />
      <AccessLog />
    </div>
  );
}
