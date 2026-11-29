import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { TeamManager } from "@/components/employer/TeamManager";

export const metadata: Metadata = { title: "Team", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function TeamPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/employer/team");
  return (
    <div className="container-page max-w-3xl py-8">
      <p className="eyebrow">Employer</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Team</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Invite teammates, manage roles and remove access.</p>
      <TeamManager />
    </div>
  );
}
