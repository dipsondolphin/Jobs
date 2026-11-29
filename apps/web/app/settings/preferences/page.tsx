import type { Metadata } from "next";
import { cookies } from "next/headers";
import { PreferenceForm } from "@/components/settings/PreferenceForm";

export const metadata: Metadata = { title: "Preferences", robots: { index: false } };

export default async function PreferencesPage() {
  const store = await cookies();
  return (
    <div className="container-page max-w-xl py-8">
      <p className="eyebrow">Settings</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Region and currency</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Used for country homepages, salary display and pricing.</p>
      <PreferenceForm country={store.get("dexxa_country")?.value ?? "NG"} currency={store.get("dexxa_currency")?.value ?? "NGN"} />
    </div>
  );
}
