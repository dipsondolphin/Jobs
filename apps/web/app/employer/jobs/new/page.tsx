import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { JobForm } from "./JobForm";

export const metadata: Metadata = { title: "Post a job" };

export default async function NewJobPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/employer/jobs/new");
  return (
    <div className="container-page max-w-3xl py-8">
      <p className="eyebrow">Employer workspace</p>
      <h1 className="mt-1 text-2xl font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>Post a vacancy</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Structured posting improves match quality and keeps you compliant with local advertising rules.</p>
      <div className="mt-6"><JobForm /></div>
    </div>
  );
}
