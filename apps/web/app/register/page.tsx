import type { Metadata } from "next";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { RegisterForm } from "./RegisterForm";

export const metadata: Metadata = { title: "Create an account" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ kind?: string; next?: string }> }) {
  const session = await getSession();
  if (session) redirect("/dashboard");
  const { kind, next } = await searchParams;
  return (
    <div className="container-page flex min-h-[70vh] items-center justify-center py-10">
      <div className="w-full max-w-lg">
        <div className="card p-7">
          <h1 className="text-xl font-semibold" style={{ color: "var(--text-primary)" }}>Create your Dexxa account</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Free for candidates, students and graduates — forever.</p>
          <RegisterForm defaultKind={kind === "employer" || kind === "university" ? kind : "candidate"} next={next ?? ""} />
        </div>
      </div>
    </div>
  );
}
