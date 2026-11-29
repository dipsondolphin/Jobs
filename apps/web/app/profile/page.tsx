import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { ProfileEditor } from "./ProfileEditor";

export const metadata: Metadata = { title: "My profile" };
export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/profile");
  const data = await apiGetSafe<any>("/candidates/me", { profile: null, completeness: { score: 0, missing: [] }, certifications: [], projects: [] }, { token: session.token });
  return (
    <div className="container-page max-w-4xl py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Candidate profile</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>Professional profile</h1>
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>Completeness {data.completeness?.score ?? 0}% · missing {data.completeness?.missing?.length ?? 0} sections</p>
        </div>
        <div className="flex gap-2">
          <Link href="/cv" className="btn btn-secondary">CV studio</Link>
          <Link href="/dashboard" className="btn btn-secondary">Dashboard</Link>
        </div>
      </div>
      <div className="mt-6"><ProfileEditor initial={data} /></div>
    </div>
  );
}
