import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { PrivacyManager } from "@/components/settings/PrivacyManager";

export const metadata: Metadata = { title: "Privacy settings", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function PrivacyPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/settings/privacy");
  return (
    <div className="container-page max-w-2xl py-8">
      <p className="eyebrow">Privacy</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Privacy and data</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Manage consent, request your data, or exercise erasure. See <Link className="link" href="/privacy">the privacy notice</Link>.</p>
      <PrivacyManager />
      <div className="mt-4 flex flex-wrap gap-2">{[["dpa","DPA"],["subprocessors","Subprocessors"],["dpia","DPIA"],["cross-border","Transfers"],["gdpr","GDPR"],["ndpa","NDPA"],["popia","POPIA"],["lgpd","LGPD"],["dpdp","DPDP"]].map(([slug, label]) => <Link key={slug} className="btn btn-secondary btn-sm" href={"/legal/" + slug}>{label}</Link>)}</div>
      <div className="mt-4 flex gap-2"><a className="btn btn-secondary btn-sm" href="/api/student/passport/pdf">Export passport</a><Link className="btn btn-secondary btn-sm" href="/settings/security">Security</Link></div>
    </div>
  );
}
