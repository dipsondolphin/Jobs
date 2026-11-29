import type { Metadata } from "next";
import { SessionList } from "@/components/settings/SessionList";
import { LoginHistory } from "@/components/settings/LoginHistory";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { PasskeyManager } from "./PasskeyManager";

export const metadata: Metadata = { title: "Security settings", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function SecuritySettingsPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/settings/security");
  return (
    <div className="container-page max-w-2xl py-8">
      <p className="eyebrow">Account</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Security</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Passkeys let you sign in with your device instead of a password.</p>
      <PasskeyManager />
      <SessionList />
      <LoginHistory />
    </div>
  );
}
