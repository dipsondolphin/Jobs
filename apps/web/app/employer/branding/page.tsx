import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { BrandingEditor } from "@/components/employer/BrandingEditor";
import { LogoUploader } from "@/components/employer/LogoUploader";

export const metadata: Metadata = { title: "Employer branding", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function BrandingPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/employer/branding");
  const data = await apiGetSafe<{ organisation: any }>("/employers/me", { organisation: null }, { token: session.token });
  if (!data.organisation) return <div className="container-page py-12"><p className="text-sm">Create an organisation first.</p></div>;
  return (
    <div className="container-page max-w-3xl py-8">
      <p className="eyebrow">Employer</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Branding</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Shape the public company page candidates see.</p>
      <div className="card mt-5 p-5"><LogoUploader orgId={data.organisation.id} /><div className="mt-3"><LogoUploader orgId={data.organisation.id} field="coverImageUrl" label="Cover image" /></div></div>
      <BrandingEditor org={data.organisation} />
    </div>
  );
}
