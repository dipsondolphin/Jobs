import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const session = await getSession();
  if (session) redirect("/dashboard");
  const { next } = await searchParams;
  return (
    <div className="container-page flex min-h-[70vh] items-center justify-center py-10">
      <div className="w-full max-w-md">
        <div className="card p-7">
          <h1 className="text-xl font-semibold" style={{ color: "var(--text-primary)" }}>Welcome back</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Sign in to manage applications, candidates and hiring.</p>
          <LoginForm next={next ?? "/dashboard"} />
        </div>
      </div>
    </div>
  );
}
